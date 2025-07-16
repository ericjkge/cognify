// src/main/llm.ts (Conceptual)

// Assume an LLM library/binding exists:
import {
    LLamaChatPromptOptions,
    LlamaChatSession,
    LlamaChatSessionOptions,
    LlamaCompletion,
    LlamaCompletionGenerationOptions,
    LlamaCompletionOptions,
    LlamaContext,
    LlamaContextOptions,
    LlamaText,
    Token,
    getLlama,
} from "node-llama-cpp";
import { retrieveContext } from "./rag"; // Import RAG function
import { getSetting } from "./settings";
import assert from "assert";
import { BrowserWindow, ipcMain } from "electron";

// Function to handle context search
async function searchContext(query: string): Promise<string> {
    const contextChunks = await retrieveContext(query, 3);
    if (contextChunks.length === 0) {
        return "No relevant context found.";
    }
    return contextChunks
        .map(
            (c, i) =>
                `Context ${i + 1} (Source: ${c.metadata?.source || "N/A"}):\n${
                    c.text
                }`
        )
        .join("\n\n");
}

// Helper function to complete session with follow-up prompt
async function completeSessionWithFollowUp(
    sessionInfo: SessionInfo,
    followUpPrompt: string,
    generationOptions: LLamaChatPromptOptions,
    abortController: AbortController,
    sessionId: string,
    mainWindow: BrowserWindow
): Promise<void> {
    return sessionInfo.session
        .prompt(followUpPrompt, {
            ...generationOptions,
            signal: abortController.signal,
            onTextChunk(text: string) {
                if (text)
                    mainWindow.webContents.send(
                        "llm-session-response",
                        sessionId,
                        text
                    );
            },
        })
        .then(() => {
            mainWindow.webContents.send("llm-session-response", sessionId, "");
            sessionInfo.abortController = null;
        });
}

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
    type UnexpectedOptionsType = "onTextChunk" | "onToken" | "signal";
    const abortControllerMap: Map<string, AbortController> = new Map();

    // LLM Completions

    ipcMain.handle(
        "create-llm-completion",
        async (
            _event,
            queryId: string,
            prompt: Token[] | string | LlamaText,
            options: {
                contextOptions?: LlamaContextOptions;
                completionOptions?: Omit<
                    LlamaCompletionOptions,
                    "contextSequence"
                >;
                generationOptions?: Omit<
                    LlamaCompletionGenerationOptions,
                    UnexpectedOptionsType
                >;
            }
        ) => {
            if (abortControllerMap.has(queryId))
                throw new Error(
                    `[create-llm-completion] Duplicate queryID ${queryId}`
                );

            const context = await model.createContext({
                contextSize: 8192,
                ...options.contextOptions,
            });
            const completion = new LlamaCompletion({
                contextSequence: context.getSequence(),
                ...options.completionOptions,
            });

            const abortController = new AbortController();
            abortControllerMap.set(queryId, abortController);

            console.log("Awaiting generation");
            const resp = await completion.generateCompletion(prompt, {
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
                ...options.generationOptions,
            });

            // Empty string signifying end of generation
            mainWindow.webContents.send("llm-completion-response", queryId, "");

            const abortResult = abortControllerMap.delete(queryId); // Can succeed or fail, if explicitely aborted
            if (!abortResult)
                throw new Error(
                    `Abort failed at the end of create-llm-completion for query ${queryId}`
                );

            return resp;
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

    ipcMain.handle(
        "create-llm-session",
        async (
            _event,
            sessionId: string,
            options: {
                contextOptions?: LlamaContextOptions;
                sessionOptions?: Omit<
                    LlamaChatSessionOptions,
                    "contextSequence"
                >;
            }
        ) => {
            if (sessionMap.has(sessionId))
                throw new Error(
                    `[create-llm-session] Duplicate sessionId ${sessionId}`
                );

            const context = await model.createContext({
                contextSize: 8192,
                ...options.contextOptions,
            });
            const session = new LlamaChatSession({
                contextSequence: context.getSequence(),
                ...options.sessionOptions,
            });

            sessionMap.set(sessionId, {
                context: context,
                session: session,
                abortController: null,
            });
            mainWindow.webContents.send("llm-session-response", sessionId, "");
        }
    );

    // Should replace this with logic in renderer
    ipcMain.handle(
        "prompt-llm-session-with-tool",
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

            // Simplified system prompt with direct tool description
            const systemPrompt = `You are a helpful AI assistant with access to the user's documents through a search function. If at any point you are unsure about a term the user is asking, are unable to give a single clear answer,
            or otherwise need additional details or context, you can search for specific information in the indexed documents using the search_context tool by responding with:

            <tool>search_context</tool>
            <parameters>
            {
                "query": "your search query"
            }
            </parameters>

            Otherwise, respond directly to the user's question. Do not mention the search function in your responses.
            
            ** IMPORTANT **: Your output will be directly displayed as text, so do NOT use Markdown or other formats that need to be rendered.

            User: ${prompt}`;

            const abortController = new AbortController();
            sessionInfo.abortController = abortController;

            let textBuffer = "";
            let isBuffering = true; // Start by buffering to check for tool call
            let isToolCall = false;

            void (await sessionInfo.session.prompt(systemPrompt, {
                maxTokens: 4096, // Arbitrary limit
                onTextChunk(text: string) {
                    if (isBuffering) {
                        textBuffer += text;

                        // If we have enough text to check for tool call
                        if (textBuffer.length >= 6) {
                            if (textBuffer.startsWith("<tool>")) {
                                console.log(
                                    "LLM: Tool call detected, buffering full tool call"
                                );
                                isToolCall = true;
                                isBuffering = false; // Stop initial buffering phase
                            } else {
                                console.log(
                                    "LLM: No tool call, switching to direct streaming"
                                );
                                isBuffering = false;
                                isToolCall = false;
                                // Send buffered text and start streaming
                                mainWindow.webContents.send(
                                    "llm-session-response",
                                    sessionId,
                                    textBuffer
                                );
                                textBuffer = "";
                            }
                        }
                    } else if (isToolCall) {
                        // Still buffering tool call
                        textBuffer += text;
                    } else {
                        // Direct streaming mode
                        if (text)
                            mainWindow.webContents.send(
                                "llm-session-response",
                                sessionId,
                                text
                            );
                    }

                    // If we're collecting a tool call, check if it's complete
                    if (isToolCall && textBuffer.includes("</parameters>")) {
                        console.log("LLM: Complete tool call received");
                        const toolMatch = textBuffer.match(
                            /<tool>search_context<\/tool>\s*<parameters>(.*?)<\/parameters>/s
                        );
                        if (toolMatch) {
                            try {
                                const params = JSON.parse(toolMatch[1]);
                                console.log(
                                    "LLM: Searching for query:",
                                    params.query
                                );

                                // Clear states before starting new prompts
                                textBuffer = "";
                                isToolCall = false;

                                // Execute search and continue conversation
                                searchContext(params.query)
                                    .then((searchResult) => {
                                        console.log(
                                            "LLM: Search successful, found",
                                            searchResult.split("\n").length,
                                            "lines of context"
                                        );
                                        const followUpPrompt = `Based on the search results:\n${searchResult}\n\nPlease continue helping the user.`;

                                        // Stream follow-up response directly
                                        return completeSessionWithFollowUp(
                                            sessionInfo,
                                            followUpPrompt,
                                            generationOptions,
                                            abortController,
                                            sessionId,
                                            mainWindow
                                        );
                                    })
                                    .catch((error) => {
                                        console.error(
                                            "LLM: Failed to execute search:",
                                            error
                                        );
                                        // Stream error follow-up directly
                                        return completeSessionWithFollowUp(
                                            sessionInfo,
                                            "I was unable to search the documents due to an error. Please continue helping the user with your general knowledge.",
                                            generationOptions,
                                            abortController,
                                            sessionId,
                                            mainWindow
                                        );
                                    });
                            } catch (error) {
                                console.error(
                                    "LLM: Failed to parse tool call:",
                                    error
                                );
                                // Reset states and ask LLM to continue
                                isToolCall = false;
                                textBuffer = "";
                                return completeSessionWithFollowUp(
                                    sessionInfo,
                                    "I encountered an error understanding the search request. Please continue helping the user with your general knowledge.",
                                    generationOptions,
                                    abortController,
                                    sessionId,
                                    mainWindow
                                );
                            }
                        } else {
                            // Invalid tool call format, ask LLM to continue
                            console.log("LLM: Invalid tool call format");
                            isToolCall = false;
                            textBuffer = "";
                            return completeSessionWithFollowUp(
                                sessionInfo,
                                "I encountered an error with the search format. Please continue helping the user with your general knowledge.",
                                generationOptions,
                                abortController,
                                sessionId,
                                mainWindow
                            );
                        }
                    }
                },
                signal: abortController.signal,
                ...generationOptions,
            }));

            // If no tool call was processed, send completion signal for regular responses
            if (!isToolCall) {
                mainWindow.webContents.send(
                    "llm-session-response",
                    sessionId,
                    ""
                );
                sessionInfo.abortController = null;
            }
        }
    );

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

            const abortController = new AbortController();
            sessionInfo.abortController = abortController;
            const result = await sessionInfo.session.prompt(prompt, {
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
            });
            mainWindow.webContents.send("llm-session-response", sessionId, "");
            sessionInfo.abortController = null;

            return result;
        }
    );

    ipcMain.handle("abort-llm-session", (_event, sessionId: string) => {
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
            return Promise.all([
                sessionInfo.context.dispose(),
                sessionInfo.session.dispose(),
            ]).then(() => console.log("Cleaned up deleted session"));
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
