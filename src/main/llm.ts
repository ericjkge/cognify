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
    console.log(contextChunks) // Debug: show retrieved chunks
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
    const followUpStartTime = Date.now(); // Debug: show follow up prompt time
    console.log(`LLM: [${sessionId}] Starting follow-up prompt at ${new Date().toISOString()}`);
    
    return sessionInfo.session.prompt(followUpPrompt, {
        ...generationOptions,
        signal: abortController.signal,
        onTextChunk(text: string) {
            if (text) mainWindow.webContents.send("llm-session-response", sessionId, text);
        }
    }).then(() => {
        const followUpEndTime = Date.now();
        const followUpDuration = followUpEndTime - followUpStartTime;
        console.log(`LLM: [${sessionId}] Follow-up prompt completed in ${followUpDuration}ms`); // Debug: show end follow up time
        mainWindow.webContents.send("llm-session-response", sessionId, "");
        sessionInfo.abortController = null;
    });
}

export let llmContext: { createSession: any };

// Switch statements for state machine transitions
enum StreamingState {
    DETECTING,      // Initial buffering to detect tool calls  
    BUFFERING_TOOL, // Buffering complete tool call
    STREAMING,      // Stream text to user
    COMPLETED       // Tool call processed/regular response finished
}

interface SessionInfo {
    context: LlamaContext;
    session: LlamaChatSession;
    abortController: AbortController | null; // If this value is not NULL, then the session is already in the process of generating text
}

// Helper function: detect if buffer contains start of tool call
function detectToolCall(textBuffer: string): { isToolCall: boolean, shouldBuffer: boolean } {
    if (textBuffer.length >= 6) {
        if (textBuffer.startsWith("<tool>")) {
            return { isToolCall: true, shouldBuffer: false };
        } else {
            return { isToolCall: false, shouldBuffer: false };
        }
    }
    return { isToolCall: false, shouldBuffer: true };
}

// Helper function: parse tool call and extract parameters
function parseToolCall(textBuffer: string): { success: boolean, params?: any, error?: string } {
    const toolMatch = textBuffer.match(/<tool>search_context<\/tool>\s*<parameters>(.*?)<\/parameters>/s);
    if (!toolMatch) {
        return { success: false, error: "Invalid tool call format" };
    }
    
    try {
        const params = JSON.parse(toolMatch[1]);
        return { success: true, params };
    } catch (error) {
        return { success: false, error: "Failed to parse tool parameters" };
    }
}

// Helper function: execute search queries
async function executeSearchQueries(params: any): Promise<string> {
    const queries: string[] = [];

    if (params.query1) queries.push(params.query1);
    if (params.query2) queries.push(params.query2);
    if (params.query3) queries.push(params.query3);
    
    if (queries.length === 0) {
        throw new Error("No valid queries found in parameters");
    }
    
    console.log(`Executing ${queries.length} search queries:`, queries);
    
    // Execute all queries in parallel
    const searchPromises = queries.map(query => searchContext(query));
    const results = await Promise.all(searchPromises);
    
    // Combine results
    let combinedResults = "";
    results.forEach((result, index) => {
        if (result && result !== "No relevant context found.") {
            combinedResults += `\n--- Search Result ${index + 1} (Query: "${queries[index]}") ---\n${result}\n`;
        }
    });
    
    return combinedResults || "No relevant context found from any queries.";
}

// Helper function: create follow-up prompt
function createFollowUpPrompt(searchResults: string, errorMessage?: string): string {
    if (errorMessage) {
        return `I encountered an error: ${errorMessage}. Please continue helping the user with your general knowledge.`;
    }
    return `Based on the search results:${searchResults}\n\nPlease continue helping the user.`;
}

export async function initializeLLM(mainWindow: BrowserWindow) {
    console.log("LLM: Loading model...");
    console.log("Process architecture:", process.arch);
    console.log("Process platform:", process.platform);

    const modelPath = getSetting("llmModelPath");
    assert(modelPath !== undefined);

    const llama = await getLlama({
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
            const startTime = Date.now();
            console.log(`LLM: [${sessionId}] Starting prompt-llm-session at ${new Date().toISOString()}`);
            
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
            const systemPrompt = `/no_think 
            
            You are a helpful Q&A chatbot with access to the user's documents through a search function. When the user asks about topics that might be covered in their materials, use the search_context tool to find relevant information.

            **When to search:**
            - Questions about specific concepts, terms, or topics
            - Requests for definitions, explanations, or details
            - Comparative questions ("compare X and Y", "difference between A and B")
            - Questions where you need current/specific information from their materials

            **How to structure searches:**
            - Use 1 query for simple, focused questions
            - Use 2-3 queries for complex or comparative questions
            - Make each query specific and focused (avoid broad terms)
            - Use domain-specific terminology when relevant

            **Examples:**
            - User: "What is photosynthesis?" -> Single query: "photosynthesis process"
            - User: "Compare mitosis and meiosis" -> Two queries: "mitosis cell division" and "meiosis cell division"
            - User: "How do neural networks learn?" -> Single query: "neural network learning training"
            - User: "Explain the differences between TCP and UDP protocols" -> Two queries: "TCP protocol characteristics" and "UDP protocol characteristics"

            Call the tool using this format:

            <tool>search_context</tool>
            <parameters>
            {
                "query1": "first query",
                "query2": "second query if needed",
                "query3": "third query if needed"
            }
            </parameters>

            Otherwise, respond directly. Do not mention the search function in your responses.

            User: ${prompt}`;

            const abortController = new AbortController();
            sessionInfo.abortController = abortController;

            // State machine variables
            let streamingState = StreamingState.DETECTING;
            let textBuffer = "";
            let toolCallProcessed = false;
            
            void (await sessionInfo.session.prompt(systemPrompt, {
                maxTokens: 4096, // Arbitrary limit
                onTextChunk(text: string) {
                    textBuffer += text;

                    switch (streamingState) {
                        case StreamingState.DETECTING: {
                            const detection = detectToolCall(textBuffer);
                            
                            if (!detection.shouldBuffer) {
                                if (detection.isToolCall) {
                                    console.log(`LLM: [${sessionId}] Tool call detected, buffering full tool call`);
                                    streamingState = StreamingState.BUFFERING_TOOL;
                                } else {
                                    console.log(`LLM: [${sessionId}] No tool call detected, switching to direct streaming`);
                                    streamingState = StreamingState.STREAMING;
                                    // Send buffered text and start streaming
                                    mainWindow.webContents.send("llm-session-response", sessionId, textBuffer);
                                    textBuffer = "";
                                }
                            }
                            break;
                        }

                        case StreamingState.BUFFERING_TOOL: {
                            // Check if tool call is complete
                            if (textBuffer.includes("</parameters>")) {
                                console.log(`LLM: [${sessionId}] Complete tool call received`);
                                console.log(textBuffer);
                                
                                const parseResult = parseToolCall(textBuffer);
                                if (parseResult.success) {
                                    console.log(`LLM: [${sessionId}] Executing search queries`);
                                    
                                    streamingState = StreamingState.COMPLETED;
                                    toolCallProcessed = true;
                                    
                                    // Execute search queries
                                    executeSearchQueries(parseResult.params!)
                                        .then(searchResults => {
                                            console.log(`LLM: [${sessionId}] Search completed`);
                                            const followUpPrompt = createFollowUpPrompt(searchResults);
                                            
                                            return completeSessionWithFollowUp(
                                                sessionInfo,
                                                followUpPrompt,
                                                generationOptions,
                                                abortController,
                                                sessionId,
                                                mainWindow
                                            );
                                        })
                                        .catch(error => {
                                            console.error(`LLM: [${sessionId}] Search failed:`, error);
                                            const followUpPrompt = createFollowUpPrompt("", error.message);
                                            
                                            return completeSessionWithFollowUp(
                                                sessionInfo,
                                                followUpPrompt,
                                                generationOptions,
                                                abortController,
                                                sessionId,
                                                mainWindow
                                            );
                                        });
                                } else {
                                    console.error(`LLM: [${sessionId}] Failed to parse tool call:`, parseResult.error);
                                    streamingState = StreamingState.COMPLETED;
                                    toolCallProcessed = true;
                                    
                                    const followUpPrompt = createFollowUpPrompt("", parseResult.error);
                                    completeSessionWithFollowUp(
                                        sessionInfo,
                                        followUpPrompt,
                                        generationOptions,
                                        abortController,
                                        sessionId,
                                        mainWindow
                                    );
                                }
                            }
                            break;
                        }

                        case StreamingState.STREAMING: {
                            // Stream text directly to user
                            if (text) {
                                mainWindow.webContents.send("llm-session-response", sessionId, text);
                            }
                            break;
                        }

                        case StreamingState.COMPLETED: {
                            // Do nothing, already handled
                            break;
                        }
                    }
                },
                signal: abortController.signal,
                ...generationOptions,
            }));

            // Send completion signal for regular responses (non-tool calls)
            if (!toolCallProcessed) {
                const totalDuration = Date.now() - startTime;
                console.log(`LLM: [${sessionId}] Session completed in ${totalDuration}ms`);
                mainWindow.webContents.send("llm-session-response", sessionId, "");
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
