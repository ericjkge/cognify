import React, {
    useState,
    useEffect,
    useRef,
    useCallback,
    SetStateAction,
} from "react";

import "./styles/App.css"; // Basic styling

import MaterialsManager from "./components/MaterialsManager";
import SettingsView from "./components/SettingsView";
import { Concept, Quiz, AppSettings } from "../shared/types";
import ReactQuill from "react-quill-new";
import "react-quill-new/dist/quill.bubble.css";
import MDEditor from "@uiw/react-md-editor";

import QuestionView from "./components/QuestionView";
import { ipcRenderer } from "electron";
import { ERROR_CAUSE_USER_ABORT, requestLLMCompletion } from "./utils/llm";
import clsx from "clsx";
import {
    NotebookPen,
    Library,
    MessageSquare,
    Captions,
    Mic,
    Settings,
} from "lucide-react";
import SaveBar from "./components/SaveBar";
import {
    createUpdateNotesSession,
    createDiffUpdateNotesSession,
    TARGET_TRANSCRIPT_LEN_CHARS,
} from "./utils/notesGeneration";
import { Deferred } from "./utils/deferred";

// Define the API shape based on preload script
declare global {
    interface Window {
        api: {
            // Basic Audio/Transcript Functions
            startWhisper: () => void;
            stopWhisper: () => void;
            generateNotes: (fullTranscript: string) => Promise<string>;
            saveSession: (sessionData: any) => Promise<boolean>;
            loadSession: (sessionId: string) => Promise<any>;
            onTranscriptUpdate: (
                callback: (transcriptSegment: string) => void
            ) => () => void;
            removeAllTranscriptListeners: () => void;

            // RAG Document Functions
            selectMaterialFolder: () => Promise<string | null>;
            selectMaterialFile: () => Promise<string | null>;
            indexDocument: (filePath: string) => Promise<number>;
            retrieveContext: (query: string, topK?: number) => Promise<any[]>;
            getIndexedDocuments: () => Promise<any[]>;
            clearStorage: () => Promise<void>;

            // Concept Functions
            extractConcepts: (
                text: string,
                sessionId: string
            ) => Promise<any[]>;
            getConcepts: (sessionId: string) => Promise<any[]>;

            // Quiz Functions
            generateQuiz: (sourceText: string, options?: any) => Promise<any>;
            evaluateQuiz: (
                quizId: string,
                userAnswers: Record<string, string | boolean>
            ) => Promise<any>;
            getQuiz: (quizId: string) => Promise<any>;

            // Settings Functions
            getSettings: () => Promise<AppSettings>;
            saveSettings: (
                newSettings: Partial<AppSettings>
            ) => Promise<AppSettings>;
            selectModelFile: (
                modelType: "llm" | "whisper"
            ) => Promise<string | null>;

            // Question Functions
            askQuestion: (question: string) => void;
            onQuestionResponse: (callback: (response: string) => void) => void;
            loadQuestionModel: (model_path: string) => void;
        };
        ipcRenderer: {
            on: (
                ...args: Parameters<typeof ipcRenderer.on>
            ) => Electron.IpcRenderer;
            off: (
                ...args: Parameters<typeof ipcRenderer.off>
            ) => Electron.IpcRenderer;
            send: (...args: Parameters<typeof ipcRenderer.send>) => void;
            invoke: (
                ...args: Parameters<typeof ipcRenderer.invoke>
            ) => Promise<any>;
        };
    }
}

type TabName = "transcript" | "materials" | "concepts" | "quiz" | "question";

function App() {
    // Session state
    const [sessionId, setSessionId] = useState<string>(`session_${Date.now()}`);

    // Basic transcript and recording state
    const [isRecording, setIsRecording] = useState(false);

    const [transcript, setTranscript] = useState("");
    const [transcriptFile, setTranscriptFile] = useState("");
    const [transcriptModified, setTranscriptModified] = useState(false);

    const [notes, setNotes] = useState("");
    const [notesFile, setNotesFile] = useState("");
    const [notesModified, setNotesModified] = useState(false);

    const [generateNotesAbortFn, setGenerateNotesAbortFn] = useState<
        null | (() => void)
    >(null);
    const [status, setStatus] = useState<string>("Idle");
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);

    // Enhanced features state
    const [activeTab, setActiveTab] = useState<TabName>("transcript");
    const [concepts, setConcepts] = useState<Concept[]>([]);
    const [quiz, setQuiz] = useState<Quiz | null>(null);

    // Settings state
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [settings, setSettings] = useState<AppSettings>({});

    // --- Load Settings ---
    useEffect(() => {
        const loadSettings = async () => {
            try {
                const appSettings = await window.api.getSettings();
                setSettings(appSettings);

                // Apply theme
                if (appSettings.theme) {
                    document.documentElement.setAttribute(
                        "data-theme",
                        appSettings.theme
                    );
                }
            } catch (error) {
                console.error("Failed to load settings:", error);
            }
        };

        loadSettings();
    }, []);

    // --- Keyboard Shortcuts ---
    const handleKeyDown = useCallback(
        (event: KeyboardEvent) => {
            // Use Cmd on macOS, Ctrl elsewhere for common shortcuts
            const modifier = window.navigator.userAgent.includes("Mac")
                ? event.metaKey
                : event.ctrlKey;

            // Don't trigger shortcuts if in an input field
            if (
                document.activeElement instanceof HTMLInputElement ||
                document.activeElement instanceof HTMLTextAreaElement ||
                document.activeElement instanceof HTMLSelectElement
            ) {
                return;
            }

            if (modifier && event.key === "r") {
                // Cmd/Ctrl + R
                event.preventDefault(); // Prevent browser refresh
                if (!isRecording) {
                    console.log("Shortcut: Start Recording");
                    startRecording();
                } else {
                    console.log("Shortcut: Stop Recording");
                    stopRecording();
                }
            } else if (modifier && event.key === "g") {
                // Cmd/Ctrl + G
                event.preventDefault();
                if (
                    generateNotesAbortFn === null &&
                    !isRecording &&
                    transcript
                ) {
                    console.log("Shortcut: Generate Notes");
                    handleGenerateNotes();
                }
            } else if (modifier && event.key === "s") {
                // Cmd/Ctrl + S
                event.preventDefault();
                console.log("Shortcut: Save Session");
                handleSaveSession();
            } else if (modifier && event.key === ",") {
                // Cmd/Ctrl + , (Common for settings)
                event.preventDefault();
                console.log("Shortcut: Open Settings");
                setIsSettingsOpen(true);
            } else if (event.key === "Escape" && isSettingsOpen) {
                // Close settings when Escape is pressed
                setIsSettingsOpen(false);
            }

            // Tab navigation shortcuts
            if (modifier && !event.shiftKey) {
                if (event.key === "1") {
                    event.preventDefault();
                    setActiveTab("transcript");
                } else if (event.key === "2") {
                    event.preventDefault();
                    setActiveTab("materials");
                } else if (event.key === "3") {
                    event.preventDefault();
                    //     setActiveTab("concepts");
                    // } else if (event.key === "4") {
                    //     event.preventDefault();
                    //     setActiveTab("quiz");
                    // } else if (event.key === "5") {
                    //     event.preventDefault();
                    setActiveTab("question");
                }
            }
        },
        [isRecording, transcript, isSettingsOpen]
    );

    useEffect(() => {
        window.addEventListener("keydown", handleKeyDown);
        console.log("Keyboard shortcut listener added.");

        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            console.log("Keyboard shortcut listener removed.");
        };
    }, [handleKeyDown]);

    // --- Transcript Handling ---
    useEffect(() => {
        if (!window.api) return; // Guard clause

        console.log("Setting up transcript listener");
        const removeListener = window.api.onTranscriptUpdate((segment) => {
            setTranscript((prev) => (prev || "") + segment + " "); // Append segment
        });

        // Cleanup listener when component unmounts
        return () => {
            console.log("Cleaning up transcript listener");
            removeListener();
        };
    }, []); // Empty dependency array means run once on mount

    // --- Audio Recording Logic ---
    const startRecording = async () => {
        window.api?.startWhisper(); // Start Whisper process
        // setTranscript(""); // Reset transcript on new recording
        // setNotes(""); // Reset notes
        setConcepts([]); // Reset concepts
        setQuiz(null); // Reset quiz
        setSessionId(`session_${Date.now()}`); // New session ID
        setIsRecording(true);
        setStatus("Recording...");
    };

    const stopRecording = () => {
        window.api?.stopWhisper(); // Stop Whisper process
        setIsRecording(false);
        setStatus("Processing transcript..."); // Status update while waiting for final segments
        // Add a small delay to ensure last chunks are processed, or use a more robust sync mechanism
        setTimeout(() => setStatus("Idle - Ready to generate notes"), 1500);

        // Auto-generate notes if enabled in settings
        if (settings.autoGenerateNotes) {
            // Add a small delay to ensure last chunks are processed
            setTimeout(() => {
                if (transcript) {
                    handleGenerateNotes();
                }
            }, 1500);
        }
    };

    // --- Note Generation ---
    function createTranscriptIterator() {
        // Part 1: Yield out transcript one element at a time

        const transcriptLinesRaw = transcript.split("\n");
        let currentChunk = transcriptLinesRaw.pop() || "";

        const transcriptLines = transcriptLinesRaw
            .map((s) => s.trim())
            .filter((s) => s.length > 0);
        transcriptLinesRaw.length = 0;

        let transcriptIdx = 0;

        // Part 2: Stream directly from transcript streamer

        let newLineDeferred: Deferred<string> = new Deferred();

        const cleanup = window.api.onTranscriptUpdate((chunk) => {
            currentChunk += chunk;
            const chunkLinesRaw = currentChunk.split("\n");
            currentChunk = chunkLinesRaw.pop() || "";

            const chunkLines = chunkLinesRaw
                .map((s) => s.trim())
                .filter((s) => s.length > 0);
            if (chunkLines.length > 0) {
                transcriptLines.push(...chunkLines);
                newLineDeferred.resolve(chunkLines[0]);
                newLineDeferred = new Deferred();
            }
        });

        return {
            getNextTranscript: async () => {
                if (transcriptIdx >= transcriptLines.length) {
                    transcriptIdx = 0;
                    transcriptLines.length = 0;
                    await newLineDeferred.promise;
                }
                if (transcriptIdx < transcriptLines.length) {
                    const result = transcriptLines[transcriptIdx];
                    transcriptLines[transcriptIdx] = ""; // cleared so it can possibly be deallocated
                    transcriptIdx += 1;
                    return result;
                }
                throw new Error(
                    "Transcript Iterator did not properly wait for transcript to be extended."
                );
            },
            abort: () => {
                newLineDeferred.reject(
                    new Error("Use aborted operation", {
                        cause: ERROR_CAUSE_USER_ABORT,
                    })
                );
            },
            cleanup,
        };
    }

    const handleGenerateNotes = async () => {
        if (!window.api) {
            alert("API not available.");
            return;
        }

        setStatus("Generating Notes...");

        let curNotes = notes;

        const { handleUpdateNotes } = createDiffUpdateNotesSession(
            (newNotes: string) => {
                curNotes = newNotes;
                setNotes(newNotes);
            }
        );
        const transcriptIterator = createTranscriptIterator();
        function cleanup() {
            transcriptIterator.cleanup();
        }

        const runningTranscript: string[] = [];
        let runningTranscriptLength = 0; // total length of all strings in runningTranscript
        for (;;) {
            let transcriptSegment: string;
            try {
                setGenerateNotesAbortFn((_) => transcriptIterator.abort);
                transcriptSegment =
                    await transcriptIterator.getNextTranscript();
            } catch (e) {
                setGenerateNotesAbortFn(null);
                if (e instanceof Error && e.cause === ERROR_CAUSE_USER_ABORT)
                    setStatus("Aborted by user");
                else {
                    cleanup();
                    setStatus(String(e));
                    throw e;
                }
                break;
            }

            if (!transcriptSegment.endsWith("\n")) transcriptSegment += "\n";
            if (
                runningTranscriptLength + transcriptSegment.length <=
                TARGET_TRANSCRIPT_LEN_CHARS
            ) {
                runningTranscriptLength += transcriptSegment.length;
                runningTranscript.push(transcriptSegment);
                continue;
            }

            const transcript = runningTranscript.join("");
            runningTranscript.length = 0;
            runningTranscript.push(transcriptSegment);
            runningTranscriptLength = transcriptSegment.length;

            if (transcript.length === 0) continue;

            console.log("Updating notes...");
            const [abortFn, handleUpdateNotesPromise] = handleUpdateNotes(
                curNotes,
                transcript
            );
            // setNotes
            setGenerateNotesAbortFn((_) => abortFn);

            const result = await handleUpdateNotesPromise;
            console.log("Generate Notes:", result);

            switch (result) {
                case "Ok":
                    continue; // Continue the infinite loop
                case "Aborted":
                    setGenerateNotesAbortFn(null);
                    setStatus("Aborted by User");
                    break;
                default:
                    setGenerateNotesAbortFn(null);
                    setStatus(`${result.name}: ${result.message}`);
                    console.error(result);
                    break; // Is this error properly handled?
            }
            break; // Mandatory so that loop breaks after result is Abort or Error
        }

        cleanup();
        return;

        try {
            const generatedNotes = await window.api.generateNotes(transcript);
            setNotes(generatedNotes);
            setStatus("Notes Generated.");

            // Auto-extract concepts when notes are generated
            handleExtractConcepts();
        } catch (error) {
            console.error("Failed to generate notes:", error);
            setStatus("Error generating notes.");
            alert(`Failed to generate notes: ${error}`);
        }

        // Auto-extract concepts if enabled in settings
        if (settings.autoExtractConcepts) {
            handleExtractConcepts();
        }
    };

    const handleGenerateNotesAbort = () => {
        if (generateNotesAbortFn) generateNotesAbortFn();
        setGenerateNotesAbortFn(null);
    };

    // --- Session Handling ---
    const handleSaveSession = async () => {
        if (!window.api) return;
        setStatus("Saving...");
        const sessionData = {
            id: sessionId,
            transcript,
            notes,
            timestamp: Date.now(),
        };
        const success = await window.api.saveSession(sessionData);
        setStatus(success ? "Session Saved" : "Save Failed");
    };

    const handleLoadSession = async (id = "default_session") => {
        if (!window.api) return;
        setStatus("Loading...");
        try {
            const data = await window.api.loadSession(id);
            setSessionId(data.id || id);
            setTranscript(data.transcript || "");
            setNotes(data.notes || "");
            setStatus("Session Loaded");

            // Load concepts for this session
            loadConcepts(data.id || id);
        } catch (error) {
            setStatus("Load Failed");
            console.error("Load error:", error);
        }
    };

    // --- Enhanced Features Handlers ---
    const handleExtractConcepts = async () => {
        if (!transcript && !notes) {
            alert("No content available for concept extraction.");
            return;
        }

        setStatus("Extracting concepts...");
        try {
            // Use notes if available, otherwise use transcript
            const sourceText = notes || transcript || "";
            const extractedConcepts = await window.api.extractConcepts(
                sourceText,
                sessionId
            );
            setConcepts(extractedConcepts);
            setStatus("Concepts extracted.");

            // Switch to concepts tab to show results
            setActiveTab("concepts");
        } catch (error) {
            console.error("Failed to extract concepts:", error);
            setStatus("Error extracting concepts.");
        }
    };

    const loadConcepts = async (id: string) => {
        try {
            const conceptsData = await window.api.getConcepts(id);
            setConcepts(conceptsData);
        } catch (error) {
            console.error("Failed to load concepts:", error);
        }
    };

    const handleGenerateQuiz = async () => {
        if (!notes && !transcript) {
            alert("No content available for quiz generation.");
            return;
        }

        setStatus("Generating quiz...");
        try {
            // Use notes if available, otherwise use transcript
            const sourceText = notes || transcript || "";

            // Extract concept terms for focus
            const focusConcepts =
                concepts.length > 0
                    ? concepts.slice(0, 3).map((c) => c.term) // Use top 3 concepts as focus
                    : undefined;

            const quizData = await window.api.generateQuiz(sourceText, {
                difficulty: "medium",
                numQuestions: 5,
                focusConcepts,
            });

            setQuiz(quizData);
            setStatus("Quiz generated.");

            // Switch to quiz tab to show results
            setActiveTab("quiz");
        } catch (error) {
            console.error("Failed to generate quiz:", error);
            setStatus("Error generating quiz.");
        }
    };

    // --- App Header/Navigation ---
    const renderAppHeader = () => {
        return (
            <header className="app-header">
                <div className="logo-section">
                    <h1 className="cognify-logo">Cognify</h1>
                </div>

                <nav className="main-nav">
                    <ul>
                        <li
                            className={
                                activeTab === "transcript" ? "active" : ""
                            }
                        >
                            <button onClick={() => setActiveTab("transcript")}>
                                <span className="nav-icon">
                                    <Captions size={18} />
                                </span>
                                <span className="nav-text">Transcript</span>
                                <span className="shortcut">⌘1</span>
                            </button>
                        </li>
                        <li
                            className={
                                activeTab === "materials" ? "active" : ""
                            }
                        >
                            <button onClick={() => setActiveTab("materials")}>
                                <span className="nav-icon">
                                    <Library size={18} />
                                </span>
                                <span className="nav-text">Materials</span>
                                <span className="shortcut">⌘2</span>
                            </button>
                        </li>
                        <li
                            className={activeTab === "question" ? "active" : ""}
                        >
                            <button onClick={() => setActiveTab("question")}>
                                <span className="nav-icon">
                                    <MessageSquare size={18} />
                                </span>
                                <span className="nav-text">Questions</span>
                                <span className="shortcut">⌘3</span>
                            </button>
                        </li>
                    </ul>
                </nav>

                <div className="header-controls">
                    <button
                        className="settings-button"
                        onClick={() => setIsSettingsOpen(true)}
                        title="Settings (⌘,)"
                    >
                        <Settings size={20} />
                    </button>
                </div>
            </header>
        );
    };

    // --- Controls for Transcript Tab ---
    const renderTranscriptControls = () => {
        if (activeTab !== "transcript") return <div className="controls" />;
        return (
            <div className="controls">
                {!isRecording ? (
                    <button
                        className="material-button primary"
                        onClick={startRecording}
                        title="Start Recording (⌘R)"
                    >
                        <Mic className="button-icon" size={18} />
                        Record
                    </button>
                ) : (
                    <button
                        className="material-button primary"
                        onClick={stopRecording}
                        title="Stop Recording (⌘R)"
                    >
                        <Mic className="button-icon" size={18} />
                        Stop
                    </button>
                )}
                {generateNotesAbortFn === null ? (
                    <button
                        className="material-button accent"
                        onClick={handleGenerateNotes}
                        title="Generate Notes (⌘G)"
                    >
                        <NotebookPen className="button-icon" size={18} />
                        Generate Notes
                    </button>
                ) : (
                    <button
                        className="material-button accent"
                        onClick={handleGenerateNotesAbort}
                        title="Abort Notes Generation"
                    >
                        <NotebookPen className="button-icon" size={18} />
                        Abort Notes
                    </button>
                )}
            </div>
        );
    };

    return (
        <div className="app">
            {renderAppHeader()}

            <main className="app-main">
                <div className="status-bar text-nowrap w-full flex">
                    <div
                        className="session-status-group min-w-0 overflow-x-scroll"
                        style={{ scrollbarWidth: "none" }}
                    >
                        <p className="session-info inline-block">
                            Session: {sessionId}
                        </p>
                        <p className="status-message inline-block">
                            Status: {status}
                        </p>
                    </div>
                    {renderTranscriptControls()}
                </div>

                <div className="tab-content">
                    {/* Transcript Tab */}
                    <div
                        className={
                            activeTab === "transcript"
                                ? "transcript-panels"
                                : "hidden"
                        }
                    >
                        <div className="transcript-panel">
                            <h2 className="transcript-panel-title">
                                Generated Notes
                            </h2>
                            <SaveBar
                                fileName={notesFile}
                                setFileName={setNotesFile}
                                fileContents={notes}
                                setFileContents={setNotes}
                                fileModified={notesModified}
                                setFileModified={setNotesModified}
                                fileFormats={[
                                    {
                                        name: "Markdown",
                                        extensions: [
                                            "md",
                                            "mkd",
                                            "mdown",
                                            "markdown",
                                        ],
                                    },
                                ]}
                                saveTitle="Save Notes"
                                uploadTitle="Upload Notes"
                            />
                            <MDEditor
                                className="transcript-quill"
                                value={notes}
                                onChange={(value) => {
                                    setNotes(value || "");
                                    setNotesModified(true);
                                }}
                                preview="edit"
                                hideToolbar={true}
                            />
                        </div>
                        <div className="transcript-panel">
                            <h2 className="transcript-panel-title">
                                Live Transcript
                            </h2>
                            <SaveBar
                                fileName={transcriptFile}
                                setFileName={setTranscriptFile}
                                fileContents={transcript}
                                setFileContents={setTranscript}
                                fileModified={transcriptModified}
                                setFileModified={setTranscriptModified}
                                fileFormats={[
                                    { name: "Text", extensions: ["txt"] },
                                ]}
                                saveTitle="Save Transcript"
                                uploadTitle="Upload Transcript"
                            />
                            <MDEditor
                                className="transcript-quill"
                                value={transcript}
                                textareaProps={{
                                    disabled: true,
                                }}
                                onChange={(newTranscript) => {
                                    setTranscript(newTranscript || "");
                                    setTranscriptModified(true);
                                }}
                                preview="edit"
                                hideToolbar={true}
                            />
                        </div>
                    </div>

                    {/* Materials Tab */}
                    <div
                        className={clsx({ hidden: activeTab !== "materials" })}
                    >
                        <MaterialsManager
                            onMaterialsUpdated={() =>
                                setStatus("Materials updated")
                            }
                        />
                    </div>

                    {/* Question Tab */}
                    <div
                        className={clsx([
                            "h-full",
                            { hidden: activeTab !== "question" },
                        ])}
                    >
                        <QuestionView />
                    </div>
                </div>
            </main>

            {isSettingsOpen && (
                <SettingsView
                    settings={settings}
                    setSettings={setSettings}
                    onClose={() => setIsSettingsOpen(false)}
                />
            )}
        </div>
    );
}

export default App;
