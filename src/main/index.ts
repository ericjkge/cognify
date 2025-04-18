import { app, BrowserWindow, ipcMain } from "electron";
import path from "path";

import { handleAudioChunk, initializeSpeechRecognition } from "./speech";
import { generateNotesFromTranscript, initializeLLM } from "./llm";
import { saveSessionData, loadSessionData } from "./storage"; // Basic storage functions

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require("electron-squirrel-startup")) {
  app.quit();
}

const createWindow = () => {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"), // Use compiled JS path
      contextIsolation: true, // Recommended security setting
      nodeIntegration: false, // Recommended security setting
    },
  });

  // Load the index.html of the app.
  if (process.env.NODE_ENV === "development") {
    mainWindow.loadURL("http://localhost:5173/");
    mainWindow.webContents.openDevTools(); // Open DevTools in dev mode
  } else {
    mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  // --- Initialize AI Models (Conceptual) ---
  // These would load models into memory - potentially time/resource intensive!
  initializeSpeechRecognition()
    .then(() => console.log("Whisper Initialized"))
    .catch((err) => console.error("Whisper Init Failed:", err));

  initializeLLM()
    .then(() => console.log("LLM Initialized"))
    .catch((err) => console.error("LLM Init Failed:", err));

  // --- IPC Handlers ---
  ipcMain.on("audio-chunk", (event, chunk: ArrayBuffer) => {
    // Pass audio chunk to the speech recognition module
    handleAudioChunk(chunk, (transcriptSegment) => {
      // Send incremental transcript back to renderer
      mainWindow.webContents.send("transcript-update", transcriptSegment);
    });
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
