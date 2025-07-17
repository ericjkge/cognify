import React, { useState, useEffect, Dispatch, SetStateAction } from 'react';
import '../styles/SettingsView.css';
import { AppSettings } from '../../shared/types';

interface SettingsViewProps {
  onClose: () => void;
  settings: AppSettings,
  setSettings: Dispatch<SetStateAction<AppSettings>>
}

const SettingsView: React.FC<SettingsViewProps> = ({ onClose, settings, setSettings }) => {
  // const [settings, setSettings] = useState<AppSettings>({});
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Load settings on component mount
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const currentSettings = await window.api.getSettings();
        setSettings(currentSettings);
        setLoading(false);
      } catch (error) {
        console.error('Failed to load settings:', error);
        setLoading(false);
      }
    };

    loadSettings();
  }, []);

  // Handle input changes
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target as HTMLInputElement;
    
    // For checkbox inputs, handle checked state
    if (type === 'checkbox') {
      const { checked } = e.target as HTMLInputElement;
      setSettings(prev => ({ ...prev, [name]: checked }));
    } else {
      setSettings(prev => ({ ...prev, [name]: value }));
    }
  };

  // Handle model path selection
  const handleSelectModelPath = async (modelType: 'llm' | 'whisper' | 'embedding') => {
    try {
      const filePath = await (window.api.selectModelFile as (modelType: 'llm' | 'whisper' | 'embedding') => Promise<string | null>)(modelType);
      if (filePath) {
        setSettings(prev => ({ 
          ...prev, 
          ...(modelType === 'llm' ? { llmModelPath: filePath } : 
              modelType === 'whisper' ? { whisperModelPath: filePath } : 
              { embeddingModelPath: filePath })
        }));
      }
    } catch (error) {
      console.error(`Failed to select ${modelType} model file:`, error);
    }
  };

  // Handle materials folder selection
  const handleSelectMaterialsFolder = async () => {
    try {
      const folderPath = await window.api.selectMaterialFolder();
      if (folderPath) {
        setSettings(prev => ({ ...prev, materialsFolderPath: folderPath }));
      }
    } catch (error) {
      console.error('Failed to select materials folder:', error);
    }
  };

  // Save settings
  const handleSave = async () => {
    setSaveStatus('saving');
    try {
      await window.api.saveSettings(settings);
      setSaveStatus('saved');
      
      // Reset status after delay
      setTimeout(() => {
        setSaveStatus('idle');
        onClose();
      }, 1500);
    } catch (error) {
      console.error('Failed to save settings:', error);
      setSaveStatus('error');
    }
  };

  if (loading) {
    return <div className="settings-container"><p>Loading settings...</p></div>;
  }

  return (
    <div className="settings-overlay">
      <div className="settings-container">
        <div className="settings-header">
          <h2>Application Settings</h2>
          <button className="close-button" onClick={onClose}>×</button>
        </div>

        <div className="settings-section">
          <h3>Models</h3>
          
          <div className="setting-item">
            <label>LLM Model Path:</label>
            <div className="path-selector">
              <input 
                type="text" 
                name="llmModelPath" 
                value={settings.llmModelPath || ''} 
                onChange={handleChange}
                readOnly
              />
              <button onClick={() => handleSelectModelPath('llm')}>Browse</button>
            </div>
          </div>
          
          <div className="setting-item">
            <label>Whisper Model Path:</label>
            <div className="path-selector">
              <input 
                type="text" 
                name="whisperModelPath" 
                value={settings.whisperModelPath || ''} 
                onChange={handleChange}
                readOnly
              />
              <button onClick={() => handleSelectModelPath('whisper')}>Browse</button>
            </div>
          </div>
          
          <div className="setting-item">
            <label>Embedding Model Path:</label>
            <div className="path-selector">
              <input 
                type="text" 
                name="embeddingModelPath" 
                value={settings.embeddingModelPath || ''} 
                onChange={handleChange}
                readOnly
              />
              <button onClick={() => handleSelectModelPath('embedding')}>Browse</button>
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h3>Study Materials</h3>
          
          <div className="setting-item">
            <label>Materials Folder:</label>
            <div className="path-selector">
              <input 
                type="text" 
                name="materialsFolderPath" 
                value={settings.materialsFolderPath || ''} 
                onChange={handleChange}
                readOnly
              />
              <button onClick={handleSelectMaterialsFolder}>Browse</button>
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h3>Appearance</h3>
          
          <div className="setting-item">
            <label>Theme:</label>
            <select 
              name="theme" 
              value={settings.theme || 'system'} 
              onChange={handleChange}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System Default</option>
            </select>
          </div>
        </div>

        <div className="settings-section">
          <h3>Behavior</h3>
          
          <div className="setting-item checkbox">
            <label>
              <input 
                type="checkbox" 
                name="autoGenerateNotes" 
                checked={settings.autoGenerateNotes || false} 
                onChange={handleChange}
              />
              Automatically generate notes after recording
            </label>
          </div>
          
          <div className="setting-item checkbox">
            <label>
              <input 
                type="checkbox" 
                name="autoExtractConcepts" 
                checked={settings.autoExtractConcepts || false} 
                onChange={handleChange}
              />
              Automatically extract concepts after generating notes
            </label>
          </div>
        </div>

        <div className="settings-footer">
          <button className="cancel-button" onClick={onClose}>Cancel</button>
          <button 
            className="save-button" 
            onClick={handleSave}
            disabled={saveStatus === 'saving'}
          >
            {saveStatus === 'idle' && 'Save'}
            {saveStatus === 'saving' && 'Saving...'}
            {saveStatus === 'saved' && 'Saved!'}
            {saveStatus === 'error' && 'Error!'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SettingsView; 