import { ipcMain, BrowserWindow } from 'electron';
import { ChildProcess, ChildProcessWithoutNullStreams, spawn } from "child_process";

export default function prepareQuestion(mainWindow: BrowserWindow) {
    let proc: ChildProcessWithoutNullStreams;
    
    function load_proc(model_path: string) {
        if (proc) {
            proc.kill();
        }

        if (model_path) {
            proc = spawn("llama-cli", ["-m", model_path]);

            proc.stdout.on("data", (data) => {
                // Send the data back to the renderer process
                if (data) {
                    const response = data.toString();
                    // Send to all renderer processes
                    mainWindow.webContents.send('llama-response', response);
                }
            });
        }
    }

    // Set up IPC handler
    ipcMain.on('ask-question', (_event, question) => {
        if (proc) {
            proc.stdin.write(question + '\n');
        }
    });

    ipcMain.on('question-model-reload', (_event, model_path: string) => {
        load_proc(model_path);
    })
}
