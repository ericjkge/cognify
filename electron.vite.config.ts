import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import { builtinModules } from 'node:module';
import react from "@vitejs/plugin-react";
import { resolve } from "path";
import tailwindcss from '@tailwindcss/vite'

// External modules that should not be bundled
const electronExternalModules = [
    "node-llama-cpp",
    "onnxruntime-node",
    "@llamaindex/huggingface"
];

export default defineConfig({
    main: {
        plugins: [
            externalizeDepsPlugin()
        ],
        build: {
            rollupOptions: {
                external: electronExternalModules,
                input: {
                    index: resolve(__dirname, "src/main/index.ts"),
                },
            },
        },
    },
    preload: {
        build: {
            rollupOptions: {
                input: {
                    index: resolve(__dirname, "src/preload/index.ts"),
                },
            },
        },
    },
    renderer: {
        root: "src/renderer",
        build: {
            rollupOptions: {
                input: {
                    index: resolve(__dirname, "src/renderer/index.html"),
                },
            },
        },
        resolve: {
            alias: {
                "@": resolve(__dirname, "src"),
            },
        },
        plugins: [react(), tailwindcss()],
    },
});
