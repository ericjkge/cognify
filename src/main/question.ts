import { ipcMain, BrowserWindow } from 'electron';
import { ChildProcess, ChildProcessWithoutNullStreams, spawn } from "child_process";

export default function prepareQuestion(mainWindow: BrowserWindow) {
    let proc: ChildProcessWithoutNullStreams;
    
    function load_proc() {
        if (proc) {
            proc.kill();
        }
        proc = spawn("llama-cli", ["-m", "models/Llama-3.2-1B-Instruct-Q2_K.gguf"]);

        proc.stdout.on("data", (data) => {
            // Send the data back to the renderer process
            if (data) {
                const response = data.toString();
                // Send to all renderer processes
                mainWindow.webContents.send('llama-response', response);
            }
        });
    }

    // Set up IPC handler
    ipcMain.on('ask-question', (event, question) => {
        proc.stdin.write(question + '\n');
    });

    ipcMain.on('question-reboot', (event) => {
        load_proc();
    })
}
