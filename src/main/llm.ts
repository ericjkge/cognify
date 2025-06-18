// src/main/llm.ts (Conceptual)

// Assume an LLM library/binding exists:
import {
    LlamaChatSession,
    getLlama,
} from "node-llama-cpp";
import { retrieveContext } from "./rag"; // Import RAG function
import { getSetting } from "./settings";
import assert from "assert";

export let llmContext: {createSession: () => LlamaChatSession}; // Replace 'any' with actual type

export async function initializeLLM() {
    console.log("LLM: Loading model...");
    console.log("Process architecture:", process.arch);
    console.log("Process platform:", process.platform);
    
    const modelPath = getSetting("llmModelPath");
    assert(modelPath);

    const llama = await getLlama({
        gpu: "metal"  // Explicitly enable Metal GPU acceleration
    });
    const model = await llama.loadModel({
        modelPath: modelPath,
    });
    const context = await model.createContext();

    const session = new LlamaChatSession({contextSequence: context.getSequence()});
    const q1 = "Hi there, how are you?";
    console.log("User: " + q1);

    const a1 = await session.prompt(q1);
    console.log("AI: " + a1);


    const q2 = "Summarize what you said";
    console.log("User: " + q2);

    const a2 = await session.prompt(q2);
    console.log("AI: " + a2);

    llmContext = {
        createSession: () =>
            new LlamaChatSession({
                contextSequence: context.getSequence(),
            }),
    };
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
