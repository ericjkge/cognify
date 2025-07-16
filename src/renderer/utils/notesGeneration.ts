import { LlamaText } from "node-llama-cpp";
import {
    ERROR_CAUSE_USER_ABORT,
    LLMSessionInterface,
    requestLLMCompletion,
    requestLLMSession,
} from "./llm";

interface AddCommand {
    type: "add";
    after: boolean;
    line: number;
    content: string;
}
interface ModifyCommand {
    type: "modify";
    line: number;
    content: string;
}
interface DeleteCommand {
    type: "delete";
    line: number;
}
type DiffCommand = AddCommand | ModifyCommand | DeleteCommand;

const generateDiffSystemPromptOld = `You are a real-time lecture note taker. Your task is to update the existing notes using diff commands based on new transcript information.

You can use these commands:
- ADD AFTER LINE X: New content to add after line X
- DELETE LINE X: Remove line X
- MODIFY LINE X: New line X

Clarifications:
- You may add multiple lines after the same line. They will all be added, and in the order that you used the command.

Rules for creating concise, high-quality notes:
 - Only make changes necessary to incorporate NEW information from the transcript
 - Preserve existing notes structure when possible
 - Don't repeat information already in the notes
 - Keep modifications minimal and focused
 - Each line should be a complete thought
 - Use markdown formatting (headers, bullets, emphasis)
 - Create SHORT, CONCISE bullet points. do NOT copy transcript verbatim
 - Delete redundant lines
 - Synthesize and summarize key concepts into short phrases
 - Use bullet points (-) for lists, **bold** for key terms, and headers (##) for topics

Example output:
ADD AFTER LINE 2: - **Gradient Descent**: Optimization algorithm that minimizes functions iteratively
MODIFY LINE 4: - Backpropagation + gradient descent = neural network training
DELETE LINE 5:

Output ONLY the diff commands, no explanations.`;

const generateDiffSystemPrompt = `You are an expert real-time lecture note taker. Your job is to incrementally update a structured set of lecture notes based on new transcript content.

Respond ONLY using these diff commands:
- ADD AFTER LINE X: New content to add after line X
- MODIFY LINE X: New version of line X
- DELETE LINE X: Delete line X

Multiple ADDs after the same line are allowed — they’ll be inserted in order.

Strict Note-Taking Rules:
- Only include NEW, non-redundant information
- DO NOT restate or duplicate existing content
- If a bullet point already exists for a topic, only MODIFY it if new information is substantial
- Avoid bloated language — use compact phrases, not full sentences
- Summarize concepts clearly and briefly (1–2 lines max)
- Use markdown: \`##\` for section headers, \`-\` for bullets, \`**bold**\` for key terms
- Prefer editing or extending existing bullets to adding similar ones
- DO NOT copy transcript verbatim
- Eliminate redundancy by DELETING repeated or near-duplicate lines

Example:
ADD AFTER LINE 3: - **Overfitting**: Model performs well on training data but poorly on unseen data  
MODIFY LINE 6: - **Cross-validation**: Evaluates model on multiple subsets to assess generalization  
DELETE LINE 8:`;

export const TARGET_TRANSCRIPT_LEN_CHARS = 256;
export const PREVIOUS_CONTEXT_LEN_CHARS = 1024;

async function generateDiff(
    session: LLMSessionInterface,
    notes: string[],
    previousContext: string,
    newTranscript: string
): Promise<string> {
    const prompt = `/no_think
${
    previousContext
        ? `Previous Context (for reference):\n...\n${previousContext}\n\n\n`
        : ""
}Current Notes (with line numbers):
${notes.map((value, index) => `${index + 1}: ${value}\n`)}


New Transcript Chunk:
${newTranscript}


Generate diff commands to update the notes:

`;

    const result = await session.prompt(prompt);

    return result;
}

function parseDiff(diffRaw: string): Error | DiffCommand[] {
    const diffCommands: DiffCommand[] = [];
    for (const line of diffRaw.split(/\n/).map((x) => x.trim())) {
        if (line) {
            const addMatch = line.match(
                /ADD (?<dir>BEFORE|AFTER) LINE (?<line_num>\d+): (?<content>.*)$/
            );
            if (addMatch) {
                diffCommands.push({
                    type: "add",
                    after: addMatch.groups?.dir === "AFTER", // default behavior should be before
                    line: parseInt(addMatch.groups?.line_num!),
                    content: addMatch.groups?.content!,
                });
                continue;
            }

            const deleteMatch = line.match(/DELETE LINE (?<line_num>\d+):?$/);
            if (deleteMatch) {
                diffCommands.push({
                    type: "delete",
                    line: parseInt(deleteMatch.groups?.line_num!),
                });
                continue;
            }

            const modifyMatch = line.match(
                /MODIFY LINE (?<line_num>\d+): (?<content>.*)$/
            );
            if (modifyMatch) {
                diffCommands.push({
                    type: "modify",
                    line: parseInt(modifyMatch.groups?.line_num!),
                    content: modifyMatch.groups?.content!,
                });
                continue;
            }

            const error_msg = `Cannot interpret instruction: "${line}"`;
            console.error(error_msg);
            return new Error(error_msg);
        }
    }
    return diffCommands;
}

function applyDiff(notes: string[], diffCommands: DiffCommand[]): string[] {
    /*
    This implementation of applyDiff is good when diff commands are applied to only a few lines.
    If there are large-scale modifications, we should implement applyDiff by iterating through notes
    and building newNotes one line at a time from the beginning. Otherwise, the runtime may be quadratic.
    */

    const newNotes = [...notes];

    // Add after -> Modify/Delete -> Add before
    function getTieBreaker(elm: DiffCommand) {
        if (elm.type === "add") return elm.after ? -1 : 1;
        return 0;
    }
    // Sort commands by line number in descending order to avoid index shifting issues
    const sortedCommands = [...diffCommands].sort((a, b) => {
        if (a.line === b.line) return getTieBreaker(a) - getTieBreaker(b);
        return b.line - a.line;
    });

    for (let i = 0, j = 0; i < sortedCommands.length; i = j) {
        let lastMod: ModifyCommand | DeleteCommand | null = null;
        const addBef: string[] = [];
        const addAft: string[] = [];
        const lineNum = sortedCommands[i].line;
        for (
            ;
            j < sortedCommands.length && lineNum == sortedCommands[j].line;
            ++j
        ) {
            const cmd = sortedCommands[j];
            if (cmd.type === "add")
                if (cmd.after) addAft.push(cmd.content);
                else addBef.push(cmd.content);
            else lastMod = cmd;
        }
        if (lastMod && lastMod.type === "delete")
            newNotes.splice(lineNum - 1, 1, ...addBef, ...addAft);
        else if (addBef.length > 0 || addAft.length > 0)
            newNotes.splice(
                lineNum - 1,
                1,
                ...addBef,
                lastMod === null ? newNotes[lineNum - 1] : lastMod.content,
                ...addAft
            );
        else if (lastMod && lastMod.type === "modify")
            newNotes[lineNum - 1] = lastMod.content;
    }

    return newNotes;
}

type HandleUpdateNotesResponse = "Ok" | "Aborted" | Error;

export function createDiffUpdateNotesSession(
    callback: (notes: string) => void
) {
    let accumulatedTranscript: string = "";

    return {
        handleUpdateNotes: (
            previousNotes: string,
            transcript: string
        ): [() => void, Promise<HandleUpdateNotesResponse>] => {
            const [session, sessionReady] = requestLLMSession(
                (chunk: string) => {},
                {
                    sessionOptions: {
                        systemPrompt: generateDiffSystemPrompt,
                    },
                }
            );
            return [
                session.abort_prompt,
                sessionReady.then(async () => {
                    let notes: string[] = previousNotes.split(/\n/);

                    // Get previous context (last 1024 chars of accumulated transcript)
                    const previousContext = accumulatedTranscript.slice(
                        -PREVIOUS_CONTEXT_LEN_CHARS
                    );

                    // Update accumulated transcript for next iteration
                    accumulatedTranscript = (
                        accumulatedTranscript +
                        "\n" +
                        transcript
                    ).slice(-PREVIOUS_CONTEXT_LEN_CHARS * 2);

                    while (true) {
                        let diffRaw;
                        try {
                            diffRaw = await generateDiff(
                                session,
                                notes,
                                previousContext,
                                transcript
                            );
                            session.delete_session();
                        } catch (e) {
                            session.delete_session();
                            if (
                                e instanceof Error &&
                                e.cause === ERROR_CAUSE_USER_ABORT
                            )
                                return "Aborted";
                            throw e;
                        }
                        console.log("Received diffRaw:", diffRaw);

                        const diffCommands = parseDiff(diffRaw);
                        if (diffCommands instanceof Error) return diffCommands;

                        if (diffCommands.length === 0) break;

                        const finalNotes = applyDiff(notes, diffCommands);
                        if (finalNotes instanceof Error) return finalNotes;

                        callback(finalNotes.join("\n"));

                        // For now, only let LLM go through one sweep of changes.
                        break;
                    }
                    return "Ok";
                }),
            ];
        },
    };
}

// #############################
// # ORDINARY NOTES GENERATION #
// #############################

export const generateSystemPromptFirst =
    "You are a real-time lecture note taker. Create concise, well-structured notes from the following lecture transcript chunk. Focus on key concepts, definitions, and important relationships. Use markdown formatting with headers (##), bullet points (-), and **bold** for key terms. Keep bullet points SHORT and CONCISE - synthesize rather than transcribe. Focus only on information explicitly mentioned in the transcript. Output only the notes in markdown with no additional commentary.";

export const generateSystemPromptUpdate =
    "You are a real-time lecture note taker. Update the previous notes with new information from the latest transcript chunk. Create SHORT, CONCISE bullet points that synthesize key concepts rather than copying transcript text. Use markdown formatting (headers ##, bullets -, **bold** for key terms). Only include information explicitly mentioned in the transcript chunks. Do not add external knowledge. Keep notes coherent and well-structured. Output only the updated notes in markdown with no additional commentary.";

export function createUpdateNotesSession(callback: (notes: string) => void): {
    handleUpdateNotes: (
        notes: string,
        transcript_chunk: string
    ) => [() => void, Promise<HandleUpdateNotesResponse>];
} {
    let pastTranscript: string = "";
    return {
        handleUpdateNotes: (notes: string, transcript_chunk: string) => {
            let systemPrompt: string;
            let user_message: string;

            if (notes.trim().length === 0) {
                systemPrompt = generateSystemPromptFirst;
                user_message = `Create markdown notes for this transcript chunk:\n\n${transcript_chunk}`;
            } else {
                systemPrompt = generateSystemPromptUpdate;
                const previousChunkInfo =
                    pastTranscript.length > 0
                        ? `Past Transcript:\n\n...\n${pastTranscript}\n\n\n\n`
                        : "";
                user_message = `Update these notes using the new transcript chunk:\n\n\n\n${previousChunkInfo}Previous Notes:\n\n${notes}\n\n\n\nNew Transcript Chunk:\n\n${transcript_chunk}`;
            }
            user_message += "/no_think";

            const [session, sessionReady] = requestLLMSession(
                (chunk: string) => {},
                {
                    sessionOptions: { systemPrompt },
                }
            );

            pastTranscript = (pastTranscript + "\n" + transcript_chunk).slice(
                -PREVIOUS_CONTEXT_LEN_CHARS
            );
            return [
                session.abort_prompt,
                sessionReady
                    .then(async (): Promise<HandleUpdateNotesResponse> => {
                        const result = await session.prompt(user_message);
                        callback(result.trim());
                        session.delete_session();
                        return "Ok";
                    })
                    .catch((e): HandleUpdateNotesResponse => {
                        session.delete_session();
                        if (
                            e instanceof Error &&
                            e.cause === ERROR_CAUSE_USER_ABORT
                        )
                            return "Aborted";
                        throw e;
                    }),
            ];
        },
    };
}
