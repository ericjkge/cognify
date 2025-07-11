// src/main/llm.ts (Conceptual)

// Assume an LLM library/binding exists:
import {
    LLamaChatPromptOptions,
    LlamaChatSession,
    LlamaCompletion,
    LlamaCompletionGenerationOptions,
    LlamaContext,
    getLlama,
} from "node-llama-cpp";
import { retrieveContext } from "./rag"; // Import RAG function
import { getSetting } from "./settings";
import assert from "assert";
import { BrowserWindow, ipcMain } from "electron";

export let llmContext: { createSession: any }; // Replace 'any' with actual type

interface SessionInfo {
    context: LlamaContext;
    session: LlamaChatSession;
    abortController: AbortController | null; // If this value is not NULL, then the session is already in the process of generating text
}

export async function initializeLLM(mainWindow: BrowserWindow) {
    console.log("LLM: Loading model...");
    console.log("Process architecture:", process.arch);
    console.log("Process platform:", process.platform);

    const modelPath = getSetting("llmModelPath");
    assert(modelPath !== undefined);

    const llama = await getLlama({
        // TODO: delete if unnecessary
        gpu: "metal", // Explicitly enable Metal GPU acceleration
    });
    let model = await llama.loadModel({
        modelPath: modelPath,
    });

    // Working test code:

    // const context = await model.createContext();

    // const session = new LlamaChatSession({contextSequence: context.getSequence()});
    // const q1 = "Hi there, how are you?";
    // console.log("User: " + q1);

    // const a1 = await session.prompt(q1);
    // console.log("AI: " + a1);

    // const q2 = "Summarize what you said";
    // console.log("User: " + q2);

    // const a2 = await session.prompt(q2);
    // console.log("AI: " + a2);

    const unexpectedOptions: string[] = ["onTextChunk", "onToken", "signal"];
    const abortControllerMap: Map<string, AbortController> = new Map();

    // LLM Completions

    ipcMain.handle(
        "create-llm-completion",
        async (
            _event,
            queryId: string,
            prompt: string,
            generationOptions: LlamaCompletionGenerationOptions
        ) => {
            if (abortControllerMap.has(queryId))
                throw new Error(
                    `[create-llm-completion] Duplicate queryID ${queryId}`
                );

            for (const unexpectedOption of unexpectedOptions)
                if (unexpectedOption in generationOptions)
                    throw new Error(
                        `create-llm-completion did not expect generation options to include ${unexpectedOption}`
                    );

            const context = await model.createContext({
                contextSize: 8192,
            });
            const completion = new LlamaCompletion({
                contextSequence: context.getSequence(),
            });

            const abortController = new AbortController();
            abortControllerMap.set(queryId, abortController);

            console.log("Awaiting generation");
            void (await completion.generateCompletion(prompt, {
                maxTokens: 4096, // Arbitrary limit
                onTextChunk(text: string) {
                    if (text)
                        mainWindow.webContents.send(
                            "llm-completion-response",
                            queryId,
                            text
                        );
                },
                signal: abortController.signal,
                ...generationOptions,
            }));

            // Empty string signifying end of generation
            mainWindow.webContents.send("llm-completion-response", queryId, "");

            const abortResult = abortControllerMap.delete(queryId); // Can succeed or fail, if explicitely aborted
            if (!abortResult)
                throw new Error(
                    `Abort failed at the end of create-llm-completion for query ${queryId}`
                );
        }
    );

    ipcMain.handle("abort-llm-completion", (_event, queryId: string) => {
        if (abortControllerMap.has(queryId)) {
            abortControllerMap.get(queryId)?.abort();
            return true;
        }
        return false;
    });

    // LLM Sessions

    const sessionMap: Map<string, SessionInfo> = new Map();

    ipcMain.handle("create-llm-session", async (_event, sessionId: string) => {
        if (sessionMap.has(sessionId))
            throw new Error(
                `[create-llm-session] Duplicate sessionId ${sessionId}`
            );

        const context = await model.createContext({
            contextSize: 8192,
        });
        const session = new LlamaChatSession({
            contextSequence: context.getSequence(),
        });

        sessionMap.set(sessionId, {
            context: context,
            session: session,
            abortController: null,
        });
        mainWindow.webContents.send("llm-session-response", sessionId, "");
    });

    ipcMain.handle(
        "prompt-llm-session",
        async (
            _event,
            sessionId: string,
            prompt: string,
            generationOptions: LLamaChatPromptOptions
        ) => {
            for (const unexpectedOption of unexpectedOptions)
                if (unexpectedOption in generationOptions)
                    throw new Error(
                        `create-llm-session did not expect generation options to include ${unexpectedOption}`
                    );

            const sessionInfo = sessionMap.get(sessionId)!;
            if (!sessionInfo)
                throw new Error(
                    `[create-llm-session] Unknown session sessionId ${sessionId}`
                );

            if (sessionInfo.abortController !== null)
                throw new Error(
                    `[create-llm-session] Session ${sessionId} is already generating text`
                );

            // --- RAG CONTEXT INJECTION ---
            let contextText = "";
            try {
                const contextChunks = await retrieveContext(prompt, 3); // top 3 relevant chunks
                if (contextChunks.length > 0) {
                    contextText = contextChunks
                        .map(
                            (c, i) =>
                                `Context Chunk ${i + 1} (Source: ${
                                    c.metadata?.source || "N/A"
                                }):\n${c.text}`
                        )
                        .join("\n\n---\n\n");
                }
            } catch (error) {
                console.error(
                    "LLM: Failed to retrieve context for question:",
                    error
                );
            }

            // Build enhanced prompt (use function calling here instead)
            const enhancedPrompt = contextText
                ? `You are a helpful assistant. The following context is from the user's documents. Use it *only if* it helps answer the user's question — otherwise, ignore it and rely on your own knowledge. Do *not* mention the context unless you use it.
                
            Relevant Context:
            ${contextText}
            
            User Question: ${prompt}`
                : prompt;

            const abortController = new AbortController();
            sessionInfo.abortController = abortController;
            void (await sessionInfo.session.prompt(enhancedPrompt, {
                maxTokens: 4096, // Arbitrary limit
                onTextChunk(text: string) {
                    if (text)
                        mainWindow.webContents.send(
                            "llm-session-response",
                            sessionId,
                            text
                        );
                },
                signal: abortController.signal,
                ...generationOptions,
            }));
            mainWindow.webContents.send("llm-session-response", sessionId, "");
            sessionInfo.abortController = null;
        }
    );

    ipcMain.handle("abort-llm-session", async (_event, sessionId: string) => {
        const sessionInfo = sessionMap.get(sessionId);
        if (sessionInfo && sessionInfo.abortController)
            sessionInfo.abortController.abort();
    });

    ipcMain.handle("delete-llm-session", async (_event, sessionId: string) => {
        const sessionInfo = sessionMap.get(sessionId);
        if (sessionInfo) {
            if (sessionInfo.abortController)
                sessionInfo.abortController.abort();
            sessionMap.delete(sessionId);
        }
    });
}

export async function generateNotesFromTranscript(
    transcript: string
): Promise<string> {
    if (!llmContext) {
        throw new Error("LLM model not initialized.");
    }

    // 1. (Optional) Extract key terms from transcript for better RAG query
    const queryTerms = transcript.substring(0, 200); // Simple example: use beginning of transcript

    // 2. Retrieve relevant context from indexed materials
    let contextText = "No relevant context found in study materials.";
    try {
        const contextChunks = await retrieveContext(queryTerms, 3); // Get top 3 chunks
        if (contextChunks.length > 0) {
            contextText = contextChunks
                .map(
                    (c, i) =>
                        `Context Chunk ${i + 1} (Source: ${
                            c.metadata?.source || "N/A"
                        }):\n${c.text}`
                )
                .join("\n\n---\n\n");
        }
    } catch (error) {
        console.error("LLM: Failed to retrieve context for notes:", error);
        // Proceed without context or handle error differently
    }

    console.log("LLM: Creating generation session...");
    const session = llmContext.createSession(); // Use actual API
    const prompt = `You are an expert note-taking assistant for STEM lectures. Given the following lecture transcript, generate concise, structured notes in Markdown format. Highlight key concepts, definitions, and formulas.

Relevant Context from Study Materials:
---
${contextText}
---

Lecture Transcript:
---
${transcript}
---

Notes (incorporating context where relevant):
`;

    console.log("LLM: Sending prompt for note generation...");
    try {
        const notes = await session.prompt(prompt); // Use actual API
        console.log("LLM: Received response with context.");
        return notes;
    } catch (error) {
        console.error("LLM: Error during note generation with context:", error);
        throw error; // Re-throw to be caught by caller
    }
}
