import React, { useState, useEffect, useRef, useCallback } from "react";
import "./styles/App.css"; // Basic styling
import MaterialsManager from "./components/MaterialsManager";
import ConceptMap from "./components/ConceptMap";
import QuizView from "./components/QuizView";
import SettingsView from "./components/SettingsView";
import { Concept, Quiz, AppSettings } from "../shared/types";
import ReactQuill from "react-quill-new";
import "react-quill-new/dist/quill.bubble.css";
import QuestionView from "./components/QuestionView";

// Define the API shape based on preload script
declare global {
    interface Window {
        api: {
            // Basic Audio/Transcript Functions
            sendAudioChunk: (chunk: ArrayBuffer) => void;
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
    }
}

type TabName = "transcript" | "materials" | "concepts" | "quiz" | "question";

function App() {
    // Session state
    const [sessionId, setSessionId] = useState<string>(`session_${Date.now()}`);

    // Basic transcript and recording state
    const [isRecording, setIsRecording] = useState(false);
    const [transcript, setTranscript] = useState<string>("");
    const [notes, setNotes] = useState<string>("");
    const [status, setStatus] = useState<string>("Idle");
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);

    // Enhanced features state
    const [activeTab, setActiveTab] = useState<TabName>("question");
    const [concepts, setConcepts] = useState<Concept[]>([]);
    const [quiz, setQuiz] = useState<Quiz | null>(null);

    // Settings state
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [settings, setSettings] = useState<AppSettings>({});

    const [editorValue, setEditorValue] = useState(
        "Default contents of editor"
    );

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
            const modifier =
                window.navigator.userAgent.includes('Mac') ? event.metaKey : event.ctrlKey;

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
                if (!isRecording && transcript) {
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
                    setActiveTab("concepts");
                } else if (event.key === "4") {
                    event.preventDefault();
                    setActiveTab("quiz");
                } else if (event.key === "5") {
                    event.preventDefault();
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
            console.log("Renderer: Received transcript segment:", segment);
            setTranscript((prev) => prev + segment + " "); // Append segment
        });

        // Cleanup listener when component unmounts
        return () => {
            console.log("Cleaning up transcript listener");
            removeListener();
        };
    }, []); // Empty dependency array means run once on mount

    // --- Audio Recording Logic ---
    const startRecording = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
            });
            mediaRecorderRef.current = new MediaRecorder(stream);
            audioChunksRef.current = []; // Clear previous chunks

            mediaRecorderRef.current.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    audioChunksRef.current.push(event.data);
                    // Send chunk as ArrayBuffer (more direct for backend processing)
                    event.data.arrayBuffer().then((buffer) => {
                        if (window.api) {
                            // Check if api is available
                            window.api.sendAudioChunk(buffer);
                        } else {
                            console.error(
                                "window.api not available to send audio chunk"
                            );
                        }
                    });
                }
            };

            mediaRecorderRef.current.onstop = () => {
                // Optionally process the full blob here if needed
                // const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
                // console.log('Recording stopped, full blob available:', audioBlob);
                stream.getTracks().forEach((track) => track.stop()); // Stop microphone access
            };

            mediaRecorderRef.current.start(1000); // Trigger dataavailable every 1 second
            setTranscript(""); // Reset transcript on new recording
            setNotes(""); // Reset notes
            setConcepts([]); // Reset concepts
            setQuiz(null); // Reset quiz
            setSessionId(`session_${Date.now()}`); // New session ID
            setIsRecording(true);
            setStatus("Recording...");
        } catch (err) {
            console.error("Error accessing microphone:", err);
            setStatus("Error: Could not access microphone.");
        }
    };

    const stopRecording = () => {
        if (
            mediaRecorderRef.current &&
            mediaRecorderRef.current.state === "recording"
        ) {
            mediaRecorderRef.current.stop();
            setIsRecording(false);
            setStatus("Processing transcript..."); // Status update while waiting for final segments
            // Add a small delay to ensure last chunks are processed, or use a more robust sync mechanism
            setTimeout(() => setStatus("Idle - Ready to generate notes"), 1500);
        }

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
    const handleGenerateNotes = async () => {
        if (!transcript) {
            alert("No transcript available to generate notes from.");
            return;
        }
        if (!window.api) {
            alert("API not available.");
            return;
        }

        setStatus("Generating Notes...");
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
            const sourceText = notes || transcript;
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
            const sourceText = notes || transcript;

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

    // --- Tab Navigation ---
    const renderTabContent = () => {
        switch (activeTab) {
            case "transcript":
                return (
                    <div id="notes-and-transcript" className="Panels">
                        <div id="notes-text-box-wrapper" className="NotesPanel">
                            <h2>Generated Notes</h2>
                            <ReactQuill
                                id="notes-text-box"
                                theme="bubble"
                                value={editorValue}
                                onChange={setEditorValue}
                            />
                        </div>
                        <div id="transcript-text-box-wrapper" className="TranscriptPanel">
                            <h2>Live Transcript</h2>
                            <textarea value={transcript} readOnly rows={15} />
                        </div>
                    </div>
                );
            case "materials":
                return (
                    <MaterialsManager
                        onMaterialsUpdated={() =>
                            setStatus("Materials updated")
                        }
                    />
                );
            case "concepts":
                return <ConceptMap concepts={concepts} />;
            case "quiz":
                return (
                    <QuizView
                        quiz={quiz}
                        onQuizComplete={(score) =>
                            setStatus(`Quiz completed with score: ${score}%`)
                        }
                    />
                );
            case "question":
                return <QuestionView llmPath={settings.llmModelPath} />
            default:
                return null;
        }
    };

    // --- App Header/Navigation ---
    const renderAppHeader = () => {
        return (
            <header className="app-header">
                <div className="logo-section">
                    <h1>Cognify</h1>
                </div>

                <nav className="main-nav">
                    <ul>
                        <li
                            className={
                                activeTab === "transcript" ? "active" : ""
                            }
                        >
                            <button onClick={() => setActiveTab("transcript")}>
                                <span className="nav-icon">📝</span>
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
                                <span className="nav-icon">📚</span>
                                <span className="nav-text">Materials</span>
                                <span className="shortcut">⌘2</span>
                            </button>
                        </li>
                        <li
                            className={activeTab === "concepts" ? "active" : ""}
                        >
                            <button onClick={() => setActiveTab("concepts")}>
                                <span className="nav-icon">🧠</span>
                                <span className="nav-text">Concepts</span>
                                <span className="shortcut">⌘3</span>
                            </button>
                        </li>
                        <li className={activeTab === "quiz" ? "active" : ""}>
                            <button onClick={() => setActiveTab("quiz")}>
                                <span className="nav-icon">❓</span>
                                <span className="nav-text">Quiz</span>
                                <span className="shortcut">⌘4</span>
                            </button>
                        </li>
                        <li className={activeTab === "question" ? "active" : ""}>
                            <button onClick={() => setActiveTab("question")}>
                                <span className="nav-icon">❓</span>
                                <span className="nav-text">Questions</span>
                                <span className="shortcut">⌘5</span>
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
                        ⚙️
                    </button>
                </div>
            </header>
        );
    };

    return (
        <div className="app">
            {renderAppHeader()}

            <main className="app-main">
                <div className="status-bar">
                    <div className="session-info">Session: {sessionId}</div>
                    <div className="status-message">{status}</div>
                    <div className="controls">
                        {!isRecording ? (
                            <button
                                className="record-button"
                                onClick={startRecording}
                                title="Start Recording (⌘R)"
                            >
                                🎙️ Record
                            </button>
                        ) : (
                            <button
                                className="stop-button"
                                onClick={stopRecording}
                                title="Stop Recording (⌘R)"
                            >
                                ⏹️ Stop
                            </button>
                        )}

                        <button
                            className="save-button"
                            onClick={handleSaveSession}
                            disabled={!transcript && !notes}
                            title="Save Session (⌘S)"
                        >
                            💾 Save
                        </button>

                        <button
                            className="notes-button"
                            onClick={handleGenerateNotes}
                            disabled={isRecording || !transcript}
                            title="Generate Notes (⌘G)"
                        >
                            📝 Generate Notes
                        </button>
                    </div>
                </div>

                {renderTabContent()}
            </main>

            {isSettingsOpen && (
                <SettingsView settings={settings} setSettings={setSettings} onClose={() => setIsSettingsOpen(false)} />
            )}
        </div>
    );
}

export default App;
