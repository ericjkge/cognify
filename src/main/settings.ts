import { app } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { AppSettings } from '../shared/types';

// Define the path for storing settings in the user data folder
const settingsPath = path.join(app.getPath('userData'), 'settings.json');

// Default settings
const defaultSettings: AppSettings = {
    llmModelPath: path.join(app.getAppPath(), 'models', 'llama3-8b-q4.gguf'),
    whisperModelPath: path.join(app.getAppPath(), 'models', 'whisper-tiny.en.bin'),
    embeddingModelPath: path.join(app.getAppPath(), 'models', 'qwen3-embedding-0.6b-onnx'),
    materialsFolderPath: path.join(app.getPath('documents'), 'Cognify', 'Materials'),
    theme: 'system',
    autoGenerateNotes: false,
    autoExtractConcepts: false
};

/**
 * Get the current application settings
 * @returns The current application settings
 */
export function getSettings(): AppSettings {
    try {
        // Check if settings file exists
        if (fs.existsSync(settingsPath)) {
            const settingsData = fs.readFileSync(settingsPath, 'utf-8');
            const settings = JSON.parse(settingsData);
            // Merge with default settings to ensure all properties exist
            return { ...defaultSettings, ...settings };
        }
        
        // If settings don't exist, create them with defaults
        saveSettings(defaultSettings);
        return defaultSettings;
    } catch (error) {
        console.error('Error loading settings:', error);
        return defaultSettings;
    }
}

/**
 * Save settings to file
 * @param newSettings Settings to save (can be partial)
 * @returns The updated settings
 */
export function saveSettings(newSettings: Partial<AppSettings>): AppSettings {
    try {
        // Get current settings and merge with new settings
        const currentSettings = getSettings();
        const updatedSettings = { ...currentSettings, ...newSettings };
        
        // Ensure the directory exists
        const dir = path.dirname(settingsPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        
        // Write settings to file
        fs.writeFileSync(settingsPath, JSON.stringify(updatedSettings, null, 2));
        console.log('Settings saved:', updatedSettings);
        
        return updatedSettings;
    } catch (error) {
        console.error('Error saving settings:', error);
        throw error;
    }
}

/**
 * Get a specific setting value
 * @param key The setting key to retrieve
 * @returns The value for the setting
 */
export function getSetting<K extends keyof AppSettings>(key: K): AppSettings[K] {
    const settings = getSettings();
    return settings[key];
}

/**
 * Set a specific setting value
 * @param key The setting key to update
 * @param value The new value for the setting
 */
export function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
    const currentSettings = getSettings();
    currentSettings[key] = value;
    saveSettings(currentSettings);
    console.log(`Setting "${key}" updated to:`, value);
} 