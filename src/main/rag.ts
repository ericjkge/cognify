import {
    Settings,
    VectorStoreIndex,
    MetadataMode,
} from 'llamaindex';
import { OllamaEmbedding } from "@llamaindex/ollama";
import { SimpleDirectoryReader } from '@llamaindex/readers/directory';
import { TextFileReader } from '@llamaindex/readers/text';
import { PDFReader } from '@llamaindex/readers/pdf';
import { DocxReader } from '@llamaindex/readers/docx';
import { DocumentChunk } from '../shared/types';
import * as path from "path";
import { fs } from '@llamaindex/env';

let vectorIndex: VectorStoreIndex | null = null

export async function initializeRag() {
    try {
        // Set embedding model globally
        Settings.embedModel = new OllamaEmbedding({
            model: "nomic-embed-text",
            config: {
              host: "http://localhost:11434"  // Local Ollama instance
            }
        }) as any; // Type assertion to bypass type mismatch

        vectorIndex = null;
        console.log("RAG: Ready to index documents (in-memory only).");

    } catch (error) {
        console.error("RAG: Failed to initialize", error);
        throw error;
    }
}

export async function indexDocument(filePath: string): Promise<number> {
    console.log(`RAG: Indexing document: ${filePath}`);
    try {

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

        // Build (or rebuild) the index every run
        vectorIndex = await VectorStoreIndex.fromDocuments(documents);
        console.log(`RAG: Successfully indexed ${documents.length} document(s) from ${filePath}`);
        return documents.length;
    } catch (error) {
        console.error(`RAG: Failed to index document ${filePath}:`, error);
        return 0;
    }
}

export async function retrieveContext(query: string, topK = 3): Promise<DocumentChunk[]> {
    console.log(`RAG: Retrieving context for query: "${query.substring(0, 50)}..."`);

    if (!vectorIndex) throw new Error("Vector index not initialized. Please index some documents first.")
    
    // Create retriever from index
    const retriever = vectorIndex.asRetriever({ similarityTopK: topK });

    // Retrieve relevant nodes
    const results = await retriever.retrieve(query)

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