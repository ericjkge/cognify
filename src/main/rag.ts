import {
    Settings,
    VectorStoreIndex,
    MetadataMode,
    storageContextFromDefaults,
} from 'llamaindex';
import { OllamaEmbedding } from "@llamaindex/ollama";
import { SimpleDirectoryReader } from '@llamaindex/readers/directory';
import { TextFileReader } from '@llamaindex/readers/text';
import { PDFReader } from '@llamaindex/readers/pdf';
import { DocxReader } from '@llamaindex/readers/docx';
import { DocumentChunk } from '../shared/types';
import * as path from "path";
import { promises as fs } from 'fs';
import { app } from 'electron'; // Option 1: Electron app
import { homedir } from 'os'; // Option 2: test-rag.ts testing

let vectorIndex: VectorStoreIndex | null = null;
let storageContext: any = null;
let persistDir: string;

export async function initializeRag() {
    try {
        // Create path for persistent storage directory
        persistDir = path.join(app.getPath('userData'), 'rag_storage'); // Option1 
        // persistDir = path.join(homedir(), 'Desktop', 'rag_storage'); // Option 2
        
        // Make storage directory and parent folders as needed
        await fs.mkdir(persistDir, { recursive: true });
        
        // Set embedding model globally
        Settings.embedModel = new OllamaEmbedding({
            model: "nomic-embed-text",
            config: {
              host: "http://localhost:11434"  // Local Ollama instance
            }
        }) as any; // Type assertion to bypass type mismatch

        // Create storage context (automatically loads existing data if present)
        storageContext = await storageContextFromDefaults({
            persistDir: persistDir
        });

        // Try to load the index from storage (otherwise set to null –> create new index)
        try {
            vectorIndex = await VectorStoreIndex.init({ storageContext });
            console.log("RAG: Loaded existing index from storage.");
        } catch (err) {
            console.log("RAG: No existing index found, will create new one on first document.");
            vectorIndex = null;
        }

        console.log(`RAG: Initialized with storage at ${persistDir}`);

    } catch (error) {
        console.error("RAG: Failed to initialize", error);
        throw error;
    }
}

// Helper: Write or update indexed_documents.json
async function saveIndexedDocument(doc: any) {
    const file = path.join(persistDir, 'indexed_documents.json');
    let docs = [];
    try {
        const data = await fs.readFile(file, 'utf8');
        docs = JSON.parse(data).documents || [];
    } catch {}
    // Remove any with same path (re-index)
    docs = docs.filter((d: any) => d.path !== doc.path);
    docs.push(doc);
    await fs.writeFile(file, JSON.stringify({ documents: docs }, null, 2));
}

export async function indexDocument(filePath: string): Promise<number> {
    console.log(`RAG: Indexing document: ${filePath}`);
    try {
        if (!storageContext) {
            throw new Error("RAG not initialized. Call initializeRag() first.");
        }

        const stat = await fs.stat(filePath);
        let documents = [];

        if (stat.isDirectory()) {
            // Use directory reader for folders
            documents = await new SimpleDirectoryReader().loadData(filePath);
        } else if (stat.isFile()) {
            // Read file content and use appropriate reader
            const fileContent = await fs.readFile(filePath);
            const ext = path.extname(filePath).toLowerCase();
            
            // File readers expect Uint8Array (not file paths)
            if (ext === ".txt") {
                documents = await new TextFileReader().loadDataAsContent(fileContent);
            } else if (ext === ".pdf") {
                documents = await new PDFReader().loadDataAsContent(fileContent);
            } else if (ext === ".docx") {
                documents = await new DocxReader().loadDataAsContent(fileContent);
            } else {
                throw new Error(`Unsupported file type: ${ext}`);
            }
        } else {
            throw new Error("Path is neither a file nor a directory.");
        }

        if (!documents.length) {
            console.warn(`RAG: No documents found at ${filePath}`);
            return 0;
        }

        if (vectorIndex) {
            // Add documents to existing index
            console.log("RAG: Adding documents to existing index...");
            for (const doc of documents) {
                vectorIndex.insert(doc);
            }
        } else {
            // Create index with storage context (automatically loads existing data if present)
            console.log("RAG: Creating/loading index with documents...");
            vectorIndex = await VectorStoreIndex.fromDocuments(documents, {
                storageContext: storageContext
            });
        }

        // Save minimal info for UI
        const statInfo = await fs.stat(filePath);
        const isDir = statInfo.isDirectory();
        const ext = isDir ? '' : path.extname(filePath).toLowerCase();
        const docInfo = {
            id: filePath + '_' + Date.now(),
            name: path.basename(filePath),
            path: filePath,
            type: isDir ? 'folder' : 'file',
            extension: ext,
            indexedAt: new Date().toISOString(),
            chunks: documents.length
        };
        await saveIndexedDocument(docInfo);

        // Persistence happens automatically with storageContextFromDefaults!
        console.log(`RAG: Successfully indexed and persisted ${documents.length} document(s) from ${filePath}`);
        return documents.length;
    } catch (error) {
        console.error(`RAG: Failed to index document ${filePath}:`, error);
        return 0;
    }
}

export async function retrieveContext(query: string, topK = 3): Promise<DocumentChunk[]> {
    console.log(`RAG: Retrieving context for query: "${query.substring(0, 50)}..."`);

    if (!vectorIndex) {
        throw new Error("Vector index not initialized. Please index some documents first.");
    }
    
    // Create retriever from index
    const retriever = vectorIndex.asRetriever({ similarityTopK: topK });

    // Retrieve relevant nodes
    const results = await retriever.retrieve(query);

    // Convert to DocumentChunk[]
    const documentChunks: DocumentChunk[] = results.map((nodeWithScore, i) => ({
        id: nodeWithScore.node.id_,
        documentId: nodeWithScore.node.metadata?.file_name || `doc_${i}`,
        text: nodeWithScore.node.getContent(MetadataMode.LLM),
        metadata: nodeWithScore.node.metadata,
        score: nodeWithScore.score,
    }));

    console.log(`RAG: Retrieved ${documentChunks.length} context chunks.`);
    return documentChunks;
}

// New: function to get indexed document info
export async function getIndexedDocuments() {
    try {
        const file = path.join(persistDir, 'indexed_documents.json');
        const data = await fs.readFile(file, 'utf8');
        return JSON.parse(data).documents || [];
    } catch {
        return [];
    }
}

// New: function to clear storage (need to initialize first for persistDir and then reinitialize later on)
export async function clearStorage(): Promise<void> {
    try {
        await fs.rm(persistDir, { recursive: true, force: true });
        vectorIndex = null;
        storageContext = null;
        console.log("RAG: Storage cleared successfully");
    } catch (error) {
        console.error("RAG: Failed to clear storage:", error);
        throw error;
    }
}

// New: function to get storage info
export async function getStorageInfo(): Promise<{
    storageDir: string;
    hasIndex: boolean;
    indexSize?: number;
}> {
    try {
        const indexStoreFile = path.join(persistDir, 'index_store.json');
        let indexSize: number | undefined;
        let hasIndex = false;

        try {
            const stats = await fs.stat(indexStoreFile);
            indexSize = stats.size;
            hasIndex = true;
        } catch {
            // File doesn't exist
        }

        return {
            storageDir: persistDir,
            hasIndex,
            indexSize
        };
    } catch (error) {
        console.error("RAG: Failed to get storage info:", error);
        throw error;
    }
} 

