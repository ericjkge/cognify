# Cognify

Cognify is an AI-powered learning assistant designed to enhance your learning experience through automated transcription, note generation, concept extraction, and quiz generation.

## Features

- **Audio Recording & Transcription**: Record lectures or study sessions and get real-time transcription.
- **Smart Note Generation**: Generate concise, structured notes from transcriptions.
- **Concept Extraction**: Automatically identify and visualize key concepts and their relationships.
- **Interactive Quizzes**: Generate quizzes based on your notes and study materials.
- **RAG Integration**: Import and index study materials to enhance note generation with relevant context.
- **Session Management**: Save and reload study sessions for continued learning.
- **Customizable Settings**: Configure models, appearance, and behavior to suit your preferences.
- **Keyboard Shortcuts**: Efficiently navigate and control the application with keyboard shortcuts.

## Installation

### Prerequisites

- Node.js (v16.x or higher)
- npm (v8.x or higher)
- Electron (v25.x or higher)

### Setup

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/cognify.git
   cd cognify
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create the models directory (if it doesn't exist) and download required models:
   ```bash
   mkdir -p models
   # Download LLM and Whisper models (see Model Setup section)
   ```

4. Start the application in development mode:
   ```bash
   npm run dev
   ```

5. Build the application for production:
   ```bash
   npm run build
   ```

### Model Setup

Cognify requires the following models to function:

1. **LLM Model**: A GGUF format model for text generation. Recommended models:
   - Llama 3 8B (Q4): Download from [Hugging Face](https://huggingface.co/TheBloke/Llama-3-8B-GGUF)

2. **Whisper Model**: For speech-to-text transcription. Recommended models:
   - Whisper Tiny or Base: These are automatically downloaded on first use.

Place these models in the `models` directory or configure their paths in the settings.

## Usage

### Getting Started

1. Launch the application using `npm start` or by running the built executable.
2. Click the "Record" button or press ⌘R (Ctrl+R on Windows/Linux) to start recording audio.
3. Speak or play lecture audio to capture content.
4. Click "Stop" or press ⌘R again to stop recording.
5. Click "Generate Notes" or press ⌘G to create structured notes from your transcript.

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| ⌘R (Ctrl+R) | Start/Stop Recording |
| ⌘G (Ctrl+G) | Generate Notes |
| ⌘S (Ctrl+S) | Save Session |
| ⌘, (Ctrl+,) | Open Settings |
| ⌘1 (Ctrl+1) | Switch to Transcript Tab |
| ⌘2 (Ctrl+2) | Switch to Materials Tab |
| ⌘3 (Ctrl+3) | Switch to Concepts Tab |
| ⌘4 (Ctrl+4) | Switch to Quiz Tab |
| Escape | Close modals |

### Working with Study Materials

1. Navigate to the "Materials" tab.
2. Click "Select Folder" to choose a directory containing study materials, or "Select File" to choose a specific document.
3. Click "Index" to process and index the selected materials.
4. Future note generation will incorporate relevant context from these materials.

### Concept Extraction and Visualization

1. After generating notes, click "Extract Concepts" to identify key terms and relationships.
2. View the concept map in the "Concepts" tab to understand connections between ideas.

### Creating and Taking Quizzes

1. With notes generated, click "Generate Quiz" to create questions based on your content.
2. Navigate to the "Quiz" tab to answer the questions.
3. Submit your answers to get immediate feedback and explanations.

### Settings Configuration

1. Click the settings icon (⚙️) or press ⌘, (Ctrl+, on Windows/Linux) to open settings.
2. Configure model paths, theme preferences, and automatic behaviors.
3. Click "Save" to apply changes.

## Troubleshooting

### Common Issues

- **Audio Recording Issues**: Ensure your microphone is properly connected and permissions are granted to the application.
- **Model Loading Errors**: Verify the model paths in settings and ensure the models are compatible.
- **Performance Problems**: For slow performance, try using smaller models or disabling automatic features.

### Logs

Application logs are stored in:
- Windows: `%APPDATA%\cognify\logs`
- macOS: `~/Library/Application Support/cognify/logs`
- Linux: `~/.config/cognify/logs`

## Development

### Project Structure

- `/src/main` - Electron main process code
- `/src/renderer` - UI components and logic
- `/src/preload` - Preload scripts for secure IPC
- `/src/shared` - Types and utilities shared between processes

### Building from Source

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev

# Build for production
npm run build

# Preview built app
npm run start
```

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Acknowledgments

- Electron for the cross-platform runtime
- React for the UI framework
- LLama and Whisper models for AI capabilities 