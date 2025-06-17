// src/main/speech.ts (Conceptual)

// Assume a whisper library/binding exists:
// import { WhisperInstance, WhisperModel } from 'some-whisper-binding';
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import path from 'path';
import { app } from 'electron';
import { BrowserWindow } from 'electron';
import { getSetting } from './settings';
import assert from 'assert';

let whisperProcess: ChildProcessWithoutNullStreams | null = null;

let mainWindow: BrowserWindow | null = null;

export function setMainWindow(win: BrowserWindow) {
  mainWindow = win;
}

export async function initializeSpeechRecognition() {
    // Load the Whisper model (e.g., tiny.en)
    console.log("Launching Whisper stream...");
    // whisperModel = await WhisperModel.load('/path/to/models/whisper-tiny.en.bin');

    // Create variables for paths to Whisper binary and model
    const binaryPath = path.join(app.getAppPath(), "bin", "whisper-stream-2");
    const modelPath = getSetting("whisperModelPath");
    assert (modelPath !== undefined);
  
    whisperProcess = spawn(binaryPath, [
        '-m', modelPath,
        '--language', 'en',
      ]);
    
    whisperProcess.stdout.on("data", (data) => {

        const text = data.toString().trim();
        console.log(`[WHISPER] ${text}`);

        if (mainWindow) {
            mainWindow.webContents.send("transcript-update", text);
          }

    });

    whisperProcess.stderr.on("data", (data) => {
        console.error(`[WHISPER ERROR] ${data.toString()}`);
    });

    whisperProcess.on("exit", (code) => {
        console.log(`[WHISPER] exited with code ${code}`);
        whisperProcess = null;
    });
}

export async function stopSpeechRecognition() {
    if (whisperProcess) {
        whisperProcess.kill();
        whisperProcess = null;
        console.log("Whisper stopped.");
    }
}

// export async function handleAudioChunk(
//     audioBuffer: ArrayBuffer,
//     onTranscriptSegment: (segment: string) => void
// ) {
//     if (!whisperModel) {
//         console.error("Speech: Whisper model not initialized.");
//         return;
//     }
//     console.log(`Speech: Received audio chunk, size: ${audioBuffer.byteLength}`);

//     // 1. Convert ArrayBuffer to required format (e.g., Float32 PCM)
//     //    This is COMPLEX and depends on input format & Whisper binding needs.
//     //    Requires audio processing libraries (e.g., 'node-wav', 'audio-buffer-utils').
//     //    Placeholder for conversion:
//     const pcmData = new Float32Array(audioBuffer.byteLength / 2); // Mock conversion

//     // 2. Process with Whisper
//     try {
//         const result = await whisperModel.process(pcmData); // Use actual API
//         const transcriptSegment = result; // Assume result is the text segment
//         console.log(`Speech: Transcription segment: "${transcriptSegment}"`);
//         onTranscriptSegment(transcriptSegment); // Send back to main process/renderer
//     } catch (error) {
//         console.error("Speech: Error during transcription:", error);
//     }
// } 