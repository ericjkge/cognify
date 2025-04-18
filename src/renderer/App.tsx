import React, { useState, useEffect, useRef, useCallback } from 'react';
import './styles/App.css'; // Basic styling

// Define the API shape based on preload script
declare global {
  interface Window {
    api: {
      sendAudioChunk: (chunk: ArrayBuffer) => void;
      generateNotes: (fullTranscript: string) => Promise<string>;
      saveSession: (sessionData: any) => Promise<boolean>;
      loadSession: (sessionId: string) => Promise<any>;
      onTranscriptUpdate: (callback: (transcriptSegment: string) => void) => () => void; // Returns cleanup function
    };
  }
}

function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [status, setStatus] = useState<string>('Idle');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // --- Transcript Handling ---
  useEffect(() => {
    if (!window.api) return; // Guard clause

    console.log("Setting up transcript listener");
    const removeListener = window.api.onTranscriptUpdate((segment) => {
      console.log("Renderer: Received transcript segment:", segment);
      setTranscript((prev) => prev + segment + ' '); // Append segment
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      audioChunksRef.current = []; // Clear previous chunks

      mediaRecorderRef.current.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
          // Send chunk as ArrayBuffer (more direct for backend processing)
          event.data.arrayBuffer().then(buffer => {
            if (window.api) { // Check if api is available
                window.api.sendAudioChunk(buffer);
            } else {
                console.error("window.api not available to send audio chunk");
            }
          });
        }
      };

      mediaRecorderRef.current.onstop = () => {
        // Optionally process the full blob here if needed
        // const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        // console.log('Recording stopped, full blob available:', audioBlob);
        stream.getTracks().forEach(track => track.stop()); // Stop microphone access
      };

      mediaRecorderRef.current.start(1000); // Trigger dataavailable every 1 second (as per DDD)
      setTranscript(''); // Reset transcript on new recording
      setNotes(''); // Reset notes
      setIsRecording(true);
      setStatus('Recording...');
    } catch (err) {
      console.error('Error accessing microphone:', err);
      setStatus('Error: Could not access microphone.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setStatus('Processing transcript...'); // Status update while waiting for final segments
      // Add a small delay to ensure last chunks are processed, or use a more robust sync mechanism
      setTimeout(() => setStatus('Idle - Ready to generate notes'), 1500);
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

      setStatus('Generating Notes...');
      try {
          const generatedNotes = await window.api.generateNotes(transcript);
          setNotes(generatedNotes);
          setStatus('Notes Generated.');
      } catch (error) {
          console.error("Failed to generate notes:", error);
          setStatus('Error generating notes.');
          alert(`Failed to generate notes: ${error}`);
      }
  };

  // --- Session Handling (Basic Example) ---
   const handleSaveSession = async () => {
       if (!window.api) return;
       setStatus('Saving...');
       const success = await window.api.saveSession({ transcript, notes, /* other data */ });
       setStatus(success ? 'Session Saved' : 'Save Failed');
   }

   const handleLoadSession = async (sessionId = "default_session") => { // Example ID
       if (!window.api) return;
       setStatus('Loading...');
       try {
           const data = await window.api.loadSession(sessionId);
           setTranscript(data.transcript || '');
           setNotes(data.notes || '');
           setStatus('Session Loaded');
       } catch (error) {
           setStatus('Load Failed');
           console.error("Load error:", error);
       }
   }


  return (
    <div className="App">
      <header className="App-header">
        <h1>Cognify MVP</h1>
        <p>Status: {status}</p>
      </header>
      <div className="Controls">
        <button onClick={isRecording ? stopRecording : startRecording}>
          {isRecording ? 'Stop Recording' : 'Start Recording'}
        </button>
        <button onClick={handleGenerateNotes} disabled={isRecording || !transcript}>
          Generate Notes
        </button>
         <button onClick={handleSaveSession} disabled={isRecording}>Save Session</button>
         <button onClick={() => handleLoadSession()} disabled={isRecording}>Load Session</button>
      </div>
      <div className="Panels">
        <div className="TranscriptPanel">
          <h2>Live Transcript</h2>
          <textarea value={transcript} readOnly rows={15} />
        </div>
        <div className="NotesPanel">
          <h2>Generated Notes</h2>
          <textarea value={notes} readOnly rows={15} placeholder="Notes will appear here..."/>
          {/* Or use a Markdown renderer: <ReactMarkdown>{notes}</ReactMarkdown> */}
        </div>
      </div>
    </div>
  );
}

export default App; 