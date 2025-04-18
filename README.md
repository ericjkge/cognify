# Cognify - AI-Powered Learning Assistant

Cognify is an Electron-based desktop application that uses AI to help students learn more effectively from lectures and educational content. The application transcribes audio from lectures in real-time and generates structured, concise notes from the transcript.

## Features (MVP)

- **Live Audio Transcription**: Record and transcribe lecture audio in real-time using a local Whisper model
- **AI-Generated Notes**: Convert lengthy transcripts into structured, concise notes using a local LLM
- **Session Management**: Save and load transcription and notes sessions

## Technology Stack

- **Electron**: Cross-platform desktop framework
- **React**: UI framework
- **TypeScript**: Type-safe JavaScript
- **Whisper.cpp**: Local speech recognition (conceptual implementation)
- **llama.cpp**: Local large language model for note generation (conceptual implementation)

## Development Setup

1. **Prerequisites**:
   - Node.js (v18 or later)
   - npm or yarn

2. **Installation**:
   ```bash
   # Clone the repository
   git clone https://github.com/yourusername/cognify.git
   cd cognify

   # Install dependencies
   npm install
   ```

3. **Development Mode**:
   ```bash
   npm run dev
   ```

4. **Build**:
   ```bash
   npm run build
   ```

## Project Structure

```
cognify/
├── models/                 # Where quantized AI models would be stored
├── public/                 # Static assets for React
├── src/
│   ├── main/               # Electron Main Process Code
│   ├── preload/            # Electron Preload Script
│   ├── renderer/           # React Frontend Code
│   └── shared/             # Code shared between main and renderer
├── package.json
└── tsconfig.json
```

## Current Status

This is an MVP (Minimum Viable Product) implementation with mock AI components. The UI and application flow are functional, but the actual AI processing is simulated.

## Future Development

- Integrate real Whisper.cpp and llama.cpp bindings
- Add more advanced note-taking features
- Implement proper SQLite storage
- Support for multiple lecture sessions
- Enhanced UI with dark mode and themes 