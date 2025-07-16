import {
    ERROR_CAUSE_USER_ABORT,
    LLMSessionInterface,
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

export const generateDiffSystemPrompt = `You are a real-time lecture note taker. Your task is to update the existing notes using diff commands based on new transcript information.

You can use these commands:
- ADD BEFORE LINE X: New content to add before line X
- ADD AFTER LINE X: New content to add after line X
- DELETE LINE X: Remove line X
- MODIFY LINE X: New line X

Clarifications:
- The line number must be a line in the notes
- You may add multiple lines after the same line. They will all be added, and in the order that you used the command.
- You may add multiple lines before the same line. They will all be added, and in the order that you used the command.
- If multiple DELETE or MODIFY are called for the same line, only the last will apply

Rules:
1. Only make changes necessary to incorporate NEW information from the transcript
2. Preserve existing notes structure when possible
3. Don't repeat information already in the notes
4. Keep modifications minimal and focused
5. Each line should be a complete thought
6. Please output the notes in markdown
7. Output ONLY the diff commands, no explanations

Example output:
ADD AFTER LINE 2:  - **Gradient Descent**: A first-order iterative optimization algorithm used to find the minimum of a function
MODIFY LINE 4:  - Backpropagation can be used with gradient descent
DELETE LINE 5:
`;

export const TARGET_TRANSCRIPT_LEN_CHARS = 256;

async function generateDiff(
    session: LLMSessionInterface,
    notes: string[],
    transcript: string
): Promise<string> {
    const prompt = `Current Notes (with line numbers):
${notes.map((value, index) => `${index + 1}: ${value}\n`)}
New Transcript Chunk:
${transcript}

Generate diff commands to update the notes:
/no_think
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

export async function createUpdateNotesSession(
    callback: (notes: string) => void
) {
    const [session, sessionReady] = requestLLMSession((chunk: string) => {}, {
        sessionOptions: {
            systemPrompt: generateDiffSystemPrompt,
        },
    });
    await sessionReady;
    return {
        abort: session.abort_prompt,
        cleanup: session.delete_session,
        handleUpdateNotes: async (
            previousNotes: string,
            transcript: string
        ): Promise<HandleUpdateNotesResponse> => {
            let notes: string[] = previousNotes.split(/\n/);

            while (true) {
                let diffRaw;
                try {
                    diffRaw = await generateDiff(session, notes, transcript);
                } catch (e) {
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
        },
    };
}
