import { contextBridge, ipcRenderer } from 'electron';
import type { AppSettings } from '../shared/types';

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('api', {
  // --- Basic Audio/Transcript Functions ---
  // Renderer to Main (one-way)
  
  // sendAudioChunk: (chunk: ArrayBuffer) => {
  //   ipcRenderer.send('audio-chunk', chunk);
  // },

  startWhisper: () => {
    ipcRenderer.send('start-whisper');
  },
  
  stopWhisper: () => {
    ipcRenderer.send('stop-whisper');
  },
  // Renderer to Main (two-way)
  generateNotes: (fullTranscript: string): Promise<string> => {
    return ipcRenderer.invoke('generate-notes', fullTranscript);
  },
  saveSession: (sessionData: any): Promise<boolean> => {
      return ipcRenderer.invoke('save-session', sessionData);
  },
  loadSession: (sessionId: string): Promise<any> => {
      return ipcRenderer.invoke('load-session', sessionId);
  },

  // Main to Renderer (listening)
  onTranscriptUpdate: (callback: (transcriptSegment: string) => void) => {
    const handler = (event: Electron.IpcRendererEvent, transcriptSegment: string) => callback(transcriptSegment);
    ipcRenderer.on('transcript-update', handler);
    // Return a cleanup function
    return () => {
        ipcRenderer.removeListener('transcript-update', handler);
    };
  },
  // Example removal function if needed elsewhere
  removeAllTranscriptListeners: () => {
      ipcRenderer.removeAllListeners('transcript-update');
  },

  // --- RAG Document Functions ---
  selectMaterialFolder: (): Promise<string | null> => {
    return ipcRenderer.invoke('select-material-folder');
  },
  selectMaterialFile: (): Promise<string | null> => {
    return ipcRenderer.invoke('select-material-file');
  },
  indexDocument: (filePath: string): Promise<number> => {
    return ipcRenderer.invoke('index-document', filePath);
  },
  getIndexedDocuments: () => ipcRenderer.invoke('get-indexed-documents'),

  // --- Concept Functions ---
  extractConcepts: (text: string, sessionId: string): Promise<any[]> => {
    return ipcRenderer.invoke('extract-concepts', text, sessionId);
  },
  getConcepts: (sessionId: string): Promise<any[]> => {
    return ipcRenderer.invoke('get-concepts', sessionId);
  },

  // --- Quiz Functions ---
  generateQuiz: (sourceText: string, options?: any): Promise<any> => {
    return ipcRenderer.invoke('generate-quiz', sourceText, options);
  },
  evaluateQuiz: (quizId: string, userAnswers: Record<string, string | boolean>): Promise<any> => {
    return ipcRenderer.invoke('evaluate-quiz', quizId, userAnswers);
  },
  getQuiz: (quizId: string): Promise<any> => {
    return ipcRenderer.invoke('get-quiz', quizId);
  },

  // --- Settings Functions ---
  getSettings: (): Promise<AppSettings> => {
    return ipcRenderer.invoke('get-settings');
  },
  saveSettings: (newSettings: Partial<AppSettings>): Promise<AppSettings> => {
    return ipcRenderer.invoke('save-settings', newSettings);
  },
  selectModelFile: (modelType: 'llm' | 'whisper' | 'embedding'): Promise<string | null> => {
    return ipcRenderer.invoke('select-model-file', modelType);
  },
  retrieveContext: (query: string, topK: number = 3) => ipcRenderer.invoke("retrieve-context", query, topK),

  // --- Question Functions ---
  askQuestion: (question: string) => {
    ipcRenderer.send('ask-question', question);
  },
  onQuestionResponse: (callback: (response: string) => void) => {
    const handler = (event: Electron.IpcRendererEvent, response: string) => callback(response);
    ipcRenderer.on('llama-response', handler);
    return () => {
      ipcRenderer.removeListener('llama-response', handler);
    };
  },
  loadQuestionModel: (model_path: string) => {
    ipcRenderer.send("question-model-reload", model_path);
  },
  clearStorage: () => ipcRenderer.invoke('clear-storage'),
});

// Expose ipcRenderer
// Copied from node-llama-cpp-project/electron/preload.ts
contextBridge.exposeInMainWorld("ipcRenderer", {
    on(...args: Parameters<typeof ipcRenderer.on>) {
        const [channel, listener] = args;
        return ipcRenderer.on(channel, (event, ...args) => listener(event, ...args));
    },
    off(...args: Parameters<typeof ipcRenderer.off>) {
        const [channel, ...omit] = args;
        return ipcRenderer.off(channel, ...omit);
    },
    send(...args: Parameters<typeof ipcRenderer.send>) {
        const [channel, ...omit] = args;
        return ipcRenderer.send(channel, ...omit);
    },
    invoke(...args: Parameters<typeof ipcRenderer.invoke>) {
        const [channel, ...omit] = args;
        return ipcRenderer.invoke(channel, ...omit);
    }
});

console.log('Preload script loaded.'); // Verify preload is running 