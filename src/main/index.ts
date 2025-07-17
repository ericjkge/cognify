import { app, BrowserWindow, ipcMain, dialog } from "electron";
import path from "path";

import { initializeSpeechRecognition, stopSpeechRecognition } from "./speech";
import { generateNotesFromTranscript, initializeLLM } from "./llm";
import { saveSessionData, loadSessionData } from "./storage"; // Basic storage functions
import { indexDocument, initializeRag, retrieveContext } from "./rag"; // Import RAG functions
import { processAndSaveConcepts } from "./concepts"; // Import concept functions
import { generateQuiz, evaluateQuiz } from "./quiz"; // Import quiz functions
import { getConceptsForSession, getQuiz } from "./storage";
import { getSettings, saveSettings } from "./settings"; // Import settings functions
import { setMainWindow } from "./speech"; // Import setMainWindow function for transcript updates
import prepareQuestion from "./question";
import fs from "fs/promises";

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
// if (require("electron-squirrel-startup")) {
//     app.quit();
// }

// ^ Removed because require is not supported by ES modules

async function try_save_file(
    content: string,
    path: string
): Promise<
    | { success: true; filePath: string }
    | { success: false; error: String | Error }
> {
    try {
        await fs.writeFile(path, content, "utf8");
        return { success: true, filePath: path };
    } catch (error) {
        console.error("Error saving file:", error);
        return {
            success: false,
            error:
                error instanceof Error
                    ? error.message
                    : "Unknown error occurred",
        };
    }
}

const createWindow = () => {
    // Create the browser window.
    const mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, "../preload/index.mjs"), // Use compiled MJS path
            contextIsolation: true, // Recommended security setting
            nodeIntegration: false, // Recommended security setting
            sandbox: false, // TODO: Recommended true, but breaks our code
        },
    });

    setMainWindow(mainWindow);

    const async_inits: Promise<void>[] = [];

    // --- Initialize AI Models (Conceptual) ---
    // These would load models into memory - potentially time/resource intensive!

    // initializeSpeechRecognition()
    //   .then(() => console.log("Whisper Initialized"))
    //   .catch((err) => console.error("Whisper Init Failed:", err));

    async_inits.push(
        initializeLLM(mainWindow)
            .then(() => console.log("LLM Initialized"))
            .catch((err) => console.error("LLM Init Failed:", err))
    );

    // Initialize RAG system
    async_inits.push(
        initializeRag()
            .then(() => console.log("RAG Initialized"))
            .catch((err) => console.error("RAG Init Failed:", err))
    );

    // --- IPC Handlers ---

    // ipcMain.on("audio-chunk", (event, chunk: ArrayBuffer) => {
    //   // Pass audio chunk to the speech recognition module
    //   handleAudioChunk(chunk, (transcriptSegment) => {
    //     // Send incremental transcript back to renderer
    //     mainWindow.webContents.send("transcript-update", transcriptSegment);
    //   });
    // });

    ipcMain.on("start-whisper", () => {
        initializeSpeechRecognition().catch(console.error);
    });

    ipcMain.on("stop-whisper", () => {
        stopSpeechRecognition();
    });

    ipcMain.handle("generate-notes", async (event, fullTranscript: string) => {
        console.log("Main: Received request to generate notes...");
        try {
            const notes = await generateNotesFromTranscript(fullTranscript);
            console.log("Main: Notes generated.");
            // Store or process notes further...
            return notes; // Send generated notes back to renderer
        } catch (error) {
            console.error("Main: Note generation failed:", error);
            throw error; // Propagate error back to renderer
        }
    });

    ipcMain.handle("save-session", async (event, sessionData: any) => {
        return await saveSessionData(sessionData);
    });

    ipcMain.handle("load-session", async (event, sessionId: string) => {
        return await loadSessionData(sessionId);
    });

    // File save handler
    ipcMain.handle(
        "save-file-as",
        async (
            event,
            content: string,
            defaultPath: string = "file.txt",
            title: string = "Save File",
            filters: Electron.FileFilter[] = []
        ) => {
            const result = await dialog.showSaveDialog(mainWindow, {
                title: title,
                defaultPath: defaultPath,
                filters:
                    filters.length > 0
                        ? filters
                        : [
                              { name: "Text Files", extensions: ["txt"] },
                              { name: "All Files", extensions: ["*"] },
                          ],
            });

            if (result.canceled || !result.filePath) {
                return { success: false, error: "Save operation cancelled by user" };
            }

            return try_save_file(content, result.filePath);
        }
    );

    ipcMain.handle("save-file", async (event, content: string, path: string) =>
        try_save_file(content, path)
    );

    ipcMain.handle("upload-file", async (event, title: string = "Select File to Upload", filters: Electron.FileFilter[] = []) => {
        const result = await dialog.showOpenDialog(mainWindow, {
            properties: ["openFile"],
            filters: filters || [
                { name: "Text Files", extensions: ["txt"] },
                { name: "All Files", extensions: ["*"] }
            ],
            title: title
        });

        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }

        const filePath = result.filePaths[0];
        try {
            const fileContent = await fs.readFile(filePath);
            return {
                path: filePath,
                content: fileContent.toString("utf-8")
            };
        } catch (error) {
            console.error("Main: File upload failed:", error);
            throw error;
        }
    })

    // --- RAG Document Indexing Handlers ---
    ipcMain.handle("select-material-folder", async () => {
        const result = await dialog.showOpenDialog(mainWindow, {
            properties: ["openDirectory"],
            title: "Select Folder Containing Study Materials",
        });
        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }
        const folderPath = result.filePaths[0];
        console.log(`Main: Selected folder for indexing: ${folderPath}`);
        return folderPath;
    });

    ipcMain.handle("select-material-file", async () => {
        const result = await dialog.showOpenDialog(mainWindow, {
            properties: ["openFile"],
            filters: [
                { name: "Documents", extensions: ["pdf", "docx", "txt"] },
            ],
            title: "Select Study Material to Index",
        });
        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }
        const filePath = result.filePaths[0];
        console.log(`Main: Selected file for indexing: ${filePath}`);
        return filePath;
    });

    ipcMain.handle("index-document", async (event, filePath: string) => {
        return await indexDocument(filePath);
    });

    // --- Concept Extraction Handlers ---
    ipcMain.handle(
        "extract-concepts",
        async (event, text: string, sessionId: string) => {
            return await processAndSaveConcepts(text, sessionId);
        }
    );

    ipcMain.handle("get-concepts", async (event, sessionId: string) => {
        return await getConceptsForSession(sessionId);
    });

    // --- Quiz Generation Handlers ---
    ipcMain.handle(
        "generate-quiz",
        async (event, sourceText: string, options: any = {}) => {
            const {
                difficulty = "medium",
                numQuestions = 5,
                focusConcepts,
            } = options;
            return await generateQuiz(
                sourceText,
                difficulty,
                numQuestions,
                focusConcepts
            );
        }
    );

    ipcMain.handle(
        "evaluate-quiz",
        async (
            event,
            quizId: string,
            userAnswers: Record<string, string | boolean>
        ) => {
            const quiz = await getQuiz(quizId);
            if (!quiz) throw new Error(`Quiz not found: ${quizId}`);
            return evaluateQuiz(quiz, userAnswers);
        }
    );

    ipcMain.handle("get-quiz", async (event, quizId: string) => {
        return await getQuiz(quizId);
    });

    // --- Settings Handlers ---
    ipcMain.handle("get-settings", async () => {
        return getSettings();
    });

    ipcMain.handle("save-settings", async (event, newSettings) => {
        return saveSettings(newSettings);
    });

    ipcMain.handle("select-model-file", async (event, modelType) => {
        const title =
            modelType === "llm"
                ? "Select LLM Model File"
                : modelType === "whisper"
                ? "Select Whisper Model File"
                : "Select Embedding Model Folder";

        if (modelType === "embedding") {
            // For embedding models, we need to select a folder containing the model files
            const result = await dialog.showOpenDialog(mainWindow, {
                properties: ["openDirectory"],
                title,
            });

            if (result.canceled || result.filePaths.length === 0) {
                return null;
            }

            return result.filePaths[0];
        } else {
            // For LLM and Whisper models, we select individual files
            const filters =
                modelType === "llm"
                    ? [{ name: "LLM Models", extensions: ["gguf", "bin", "model"] }]
                    : [{ name: "Whisper Models", extensions: ["bin", "model"] }];

            const result = await dialog.showOpenDialog(mainWindow, {
                properties: ["openFile"],
                filters,
                title,
            });

            if (result.canceled || result.filePaths.length === 0) {
                return null;
            }

            return result.filePaths[0];
        }
    });

    ipcMain.handle(
        "retrieve-context",
        async (event, query: string, topK: number = 3) => {
            return await retrieveContext(query, topK);
        }
    );

    ipcMain.handle("get-indexed-documents", async () => {
        const { getIndexedDocuments } = await import("./rag");
        return await getIndexedDocuments();
    });

    ipcMain.handle("clear-storage", async () => {
        const { clearStorage } = await import("./rag");
        return await clearStorage();
    });

    // Prepare questions
    prepareQuestion(mainWindow);

    Promise.all(async_inits).then(() => {
        // Load the index.html of the app.
        if (process.env.NODE_ENV === "development") {
            mainWindow.loadURL("http://localhost:5173/");
            mainWindow.webContents.openDevTools(); // Open DevTools in dev mode
        } else {
            mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
        }
    });
};

app.on("ready", createWindow);

// Quit when all windows are closed, except on macOS.
app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
        app.quit();
    }
});

app.on("activate", () => {
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});
