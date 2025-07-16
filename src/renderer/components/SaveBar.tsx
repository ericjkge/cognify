import clsx from "clsx";
import { Save, FileUp } from "lucide-react";
import React, { Dispatch, useEffect, useRef, useState } from "react";

export type SaveBarProps = {
    fileName: string;
    setFileName: Dispatch<React.SetStateAction<string>>;
    fileContents: string;
    setFileContents: Dispatch<React.SetStateAction<string>>;
    fileModified: boolean;
    setFileModified: Dispatch<React.SetStateAction<boolean>>;
    fileFormats: Electron.FileFilter[];
    saveTitle?: string;
    uploadTitle?: string;
    disableFileRename?: boolean;
};

export default function SaveBar({
    fileName,
    setFileName: parentSetFileName,
    fileContents,
    setFileContents,
    fileModified,
    setFileModified,
    fileFormats,
    saveTitle,
    uploadTitle,
    disableFileRename = false,
}: SaveBarProps) {
    const [fileNameModified, setFileNameModified] = useState<boolean>(true);

    const inputRef = useRef<HTMLInputElement>(null);
    const prevFileName = useRef<string>(null);

    const scroll_filename_input = () => {
        if (inputRef.current && (document.activeElement !== inputRef.current))
            inputRef.current.scrollLeft = inputRef.current.scrollWidth;
    }
    useEffect(scroll_filename_input, [fileName]);

    const setFileName = (newFileName: string) => {
        parentSetFileName(newFileName);
    };

    const save_as_fn = () => {
        window.ipcRenderer
            .invoke(
                "save-file-as",
                fileContents,
                fileName,
                saveTitle || "Save File",
                fileFormats
            )
            .then((result) => {
                if (result.success) {
                    prevFileName.current = result.filePath;
                    setFileName(result.filePath);
                    setFileModified(false);
                } else if (result.error !== "Save operation cancelled by user")
                    alert(result.error);
            });
    };

    return (
        <div
            className={clsx(
                "flex flex-row text-(--text-lighter) gap-1",
                "[&_button]:px-1 [&_button]:hover:bg-(--background-color) [&_button]:transition-colors [&_button]:border [&_button]:border-(--border-color) [&_button]:flex [&_button]:items-center [&_button]:gap-1 [&_button]:rounded-sm"
            )}
        >
            <input
                type="text"
                className="grow h-full w-0 rounded-sm px-2 focus:outline-(--primary-color) focus:outline-1"
                placeholder="Untitled"
                value={fileName || ""}
                onChange={(e) => {
                    setFileNameModified(true);
                    setFileName(e.target.value);
                }}
                disabled={disableFileRename}
                onBlur={(e) => {
                    e.target.scrollLeft = e.target.scrollWidth;
                }}
                ref={inputRef}
            />
            <button
                type="button"
                disabled={!fileModified}
                onClick={() => {
                    if (fileName !== prevFileName.current) save_as_fn();
                    else
                        window.ipcRenderer
                            .invoke("save-file", fileContents, fileName)
                            .then((result) => {
                                if (result.success) {
                                    setFileName(result.filePath);
                                    setFileModified(false);
                                } else alert(result.error);
                            });
                }}
            >
                <Save size={16} /> Save
            </button>
            <button type="button" onClick={save_as_fn}>
                <Save size={16} /> Save as
            </button>
            <button
                type="button"
                onClick={() =>
                    window.ipcRenderer
                        .invoke("upload-file", uploadTitle, fileFormats)
                        .then((result) => {
                            if (result !== null) {
                                prevFileName.current = result.path;
                                setFileContents(result.content);
                                setFileName(result.path);
                                setFileModified(false);
                            }
                        })
                }
            >
                <FileUp size={16} /> Upload
            </button>
        </div>
    );
}
