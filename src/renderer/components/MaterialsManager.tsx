import React, { useState } from 'react';
import { FileUp, FolderUp, RefreshCw } from 'lucide-react';

interface MaterialsManagerProps {
  onMaterialsUpdated?: () => void; // Optional callback when materials are updated
}

const MaterialsManager: React.FC<MaterialsManagerProps> = ({ onMaterialsUpdated }) => {
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [indexingStatus, setIndexingStatus] = useState<string>('');
  const [isIndexing, setIsIndexing] = useState<boolean>(false);
  const [indexedChunks, setIndexedChunks] = useState<number>(0);
  const [query, setQuery] = useState('');
  const [retrievalResults, setRetrievalResults] = useState<any[]>([]);
  const [retrievalStatus, setRetrievalStatus] = useState('');

  const handleSelectFile = async () => {
    try {
      const filePath = await window.api.selectMaterialFile();
      if (filePath) {
        setSelectedFile(filePath);
        setIndexingStatus(`Selected: ${filePath}`);
      }
    } catch (error) {
      console.error('Error selecting file:', error);
      setIndexingStatus('Error selecting file.');
    }
  };

  const handleSelectFolder = async () => {
    try {
      const folderPath = await window.api.selectMaterialFolder();
      if (folderPath) {
        setSelectedFile(folderPath);
        setIndexingStatus(`Selected folder: ${folderPath}`);
      }
    } catch (error) {
      console.error('Error selecting folder:', error);
      setIndexingStatus('Error selecting folder.');
    }
  };

  const handleIndexDocument = async () => {
    if (!selectedFile) {
      setIndexingStatus('Please select a file first.');
      return;
    }

    try {
      setIsIndexing(true);
      setIndexingStatus('Indexing document...');
      
      const chunks = await window.api.indexDocument(selectedFile);
      
      setIndexedChunks(chunks);
      setIndexingStatus(`Successfully indexed ${chunks} chunks from ${selectedFile}`);
      
      if (onMaterialsUpdated) {
        onMaterialsUpdated();
      }
    } catch (error) {
      console.error('Error indexing document:', error);
      setIndexingStatus('Error during indexing.');
    } finally {
      setIsIndexing(false);
    }
  };

  const handleRetrieveContext = async () => {
    if (!query) {
      setRetrievalStatus('Please enter a query.');
      return;
    }
    setRetrievalStatus('Retrieving...');
    try {
      const results = await window.api.retrieveContext(query, 3);
      setRetrievalResults(results);
      setRetrievalStatus(`Retrieved ${results.length} chunks.`);
    } catch (error) {
      setRetrievalStatus('Error retrieving context.');
      setRetrievalResults([]);
    }
  };

  return (
    <div className="materials-manager">
      <div className="materials-header">
        <h2>Study Materials</h2>
        <p className="materials-description">
          Upload files or folders to use as reference materials for your learning sessions
        </p>
      </div>

      <div className="materials-actions">
        <button 
          className="material-button primary"
          onClick={handleSelectFile} 
          disabled={isIndexing}
        >
          <FileUp className="button-icon" size={18} />
          <span className="button-text">Select File</span>
        </button>
        
        <button 
          className="material-button secondary"
          onClick={handleSelectFolder} 
          disabled={isIndexing}
        >
          <FolderUp className="button-icon" size={18} />
          <span className="button-text">Select Folder</span>
        </button>
        
        <button 
          className="material-button accent"
          onClick={handleIndexDocument} 
          disabled={isIndexing || !selectedFile}
        >
          <RefreshCw className={`button-icon ${isIndexing ? 'spinning' : ''}`} size={18} />
          <span className="button-text">
            {isIndexing ? 'Indexing...' : 'Index Materials'}
          </span>
        </button>
      </div>
      
      <div className="status-display">
        <p>Status: {indexingStatus}</p>
        {indexedChunks > 0 && (
          <p>Indexed chunks: {indexedChunks}</p>
        )}
      </div>
      <hr />
      <h3>Test Retrieval</h3>
      <input
        type="text"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Enter a query"
        disabled={isIndexing}
      />
      <button onClick={handleRetrieveContext} disabled={isIndexing || !query}>
        Retrieve Context
      </button>
      <div className="status-display">
        <p>{retrievalStatus}</p>
        {retrievalResults.length > 0 && (
          <ul>
            {retrievalResults.map((chunk, i) => (
              <li key={i}>
                <strong>{chunk.documentId}</strong>: {chunk.text.substring(0, 100)}...
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default MaterialsManager; 