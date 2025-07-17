import {
    Settings,
    SentenceSplitter,
    VectorStoreIndex,
    MetadataMode,
    storageContextFromDefaults,
} from 'llamaindex';
import { HuggingFaceEmbedding } from "@llamaindex/huggingface";
import { SimpleDirectoryReader } from '@llamaindex/readers/directory';
import { TextFileReader } from '@llamaindex/readers/text';
import { PDFReader } from '@llamaindex/readers/pdf';
import { DocxReader } from '@llamaindex/readers/docx';
import { DocumentChunk } from '../shared/types';
import { getSetting } from './settings';
import * as path from "path";
import { promises as fs } from 'fs';
import { app } from 'electron'; // Option 1: Electron app
import { homedir } from 'os'; // Option 2: test-rag.ts testing
import assert from 'assert';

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
        
        // Set embedding model globally with fallback
        const modelPath = getSetting("embeddingModelPath");
        try {
            Settings.embedModel = new HuggingFaceEmbedding({
                modelType: modelPath,
            });
        } catch (error) {
            console.log("RAG: Falling back to default embedding model");
            Settings.embedModel = new HuggingFaceEmbedding();
        }


        // Manually set SentenceSplitter to control chunk size
        Settings.nodeParser = new SentenceSplitter({
            chunkSize: 256,
            chunkOverlap: 32,
        });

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

// Helper: Write or update indexed_documents.json (for UI display)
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

        // Debug (check sentenceSplitter chunk sizes before indexing)
        console.log("RAG: Analyzing document chunks before indexing...");
        let totalChunks = 0;
        let chunkSizes: number[] = [];
        
        for (const doc of documents) {
            // Split document into nodes using the configured node parser
            const nodes = await Settings.nodeParser.getNodesFromDocuments([doc]);
            totalChunks += nodes.length;
            
            for (const node of nodes) {
                const chunkText = node.getContent(MetadataMode.NONE);
                const chunkSize = chunkText.length; // Character count
                chunkSizes.push(chunkSize);
            }
        }
        
        if (chunkSizes.length > 0) {
            const avgChunkSize = chunkSizes.reduce((a, b) => a + b, 0) / chunkSizes.length;
            const minChunkSize = Math.min(...chunkSizes);
            const maxChunkSize = Math.max(...chunkSizes);
            
            console.log(`RAG: Chunk analysis:`);
            console.log(`  - Total chunks: ${totalChunks}`);
            console.log(`  - Average chunk size: ${avgChunkSize.toFixed(0)} characters`);
            console.log(`  - Min chunk size: ${minChunkSize} characters`);
            console.log(`  - Max chunk size: ${maxChunkSize} characters`);
            console.log(`  - Configured chunk size: 256 tokens`);
            console.log(`  - Sample chunk sizes: ${chunkSizes.slice(0, 5).join(', ')} characters`);
        }

        if (vectorIndex) {
            console.log("RAG: Adding documents to existing index...");
            
            // Manually chunk documents
            let allNodes = [];
            for (const doc of documents) {
                const nodes = await Settings.nodeParser.getNodesFromDocuments([doc]);
                allNodes.push(...nodes);
            }

            console.log(`RAG: Created ${allNodes.length} nodes from ${documents.length} documents`);

            // Add pre-chunked nodes to existing index
            for (const node of allNodes) {
                vectorIndex.insert(node);
            }
        } else {
            console.log("RAG: Creating/loading index with documents...");
            
            // Manually chunk documents
            console.log("RAG: Manually chunking documents with configured node parser...");
            let allNodes = [];
            for (const doc of documents) {
                const nodes = await Settings.nodeParser.getNodesFromDocuments([doc]);
                allNodes.push(...nodes);
            }
            
            console.log(`RAG: Created ${allNodes.length} nodes from ${documents.length} documents`);
            
            // Create index with pre-chunked nodes (NOTE: using init instead of fromDocuments because buggy chunking)
            vectorIndex = await VectorStoreIndex.init({
                nodes: allNodes,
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
        text: nodeWithScore.node.getContent(MetadataMode.LLM), // LLM mode only adds ~100 extra char
        metadata: nodeWithScore.node.metadata,
        score: nodeWithScore.score,
    }));

    // Debug: Log chunk sizes in retrieved results
    console.log(`RAG: Retrieved ${documentChunks.length} context chunks.`);
    if (documentChunks.length > 0) {
        const chunkSizes = documentChunks.map(chunk => chunk.text.length);
        const avgSize = chunkSizes.reduce((a, b) => a + b, 0) / chunkSizes.length;
        console.log(`RAG: Retrieved chunk sizes - Avg: ${avgSize.toFixed(0)} chars, Sizes: [${chunkSizes.join(', ')}]`);
    }
    
    return documentChunks;
}

// New: function to get indexed document info (for UI display)
export async function getIndexedDocuments() {
    try {
        const file = path.join(persistDir, 'indexed_documents.json');
        const data = await fs.readFile(file, 'utf8');
        return JSON.parse(data).documents || [];
    } catch {
        return [];
    }
}

// New: function to clear storage (need to initialize first for persistDir but automatically reinitializes later on)
export async function clearStorage(): Promise<void> {
    try {
        await fs.rm(persistDir, { recursive: true, force: true });
        vectorIndex = null;
        storageContext = null;
        console.log("RAG: Storage cleared successfully");
        await initializeRag();
        console.log("RAG: Re-initialized after clearing storage");
    } catch (error) {
        console.error("RAG: Failed to clear storage:", error);
        throw error;
    }
}

// New: function to get storage info (UNUSED)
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