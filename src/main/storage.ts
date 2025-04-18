// src/main/storage.ts (Conceptual)
// This is a mock implementation for now - would be replaced with actual SQLite implementation
import Database from 'better-sqlite3';
import { app } from 'electron';
import * as path from 'path';
import * as fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';

import { 
    DocumentChunk, 
    Concept, 
    Quiz, 
    QuizAttempt, 
    Session,
    Transcript,
    Note
} from '../shared/types';

// In-memory storage for this demo
const sessions: Record<string, any> = {};
const quizzes: Record<string, Quiz> = {};
const conceptsBySession: Record<string, Concept[]> = {};

// --- Database Setup ---
let db: Database.Database;

// Initialize the database on module load
(async function() {
    try {
        await initializeStorage();
    } catch (error) {
        console.error("Failed to initialize database on module load:", error);
        // Use mock implementations for functions if database initialization fails
        setupMockImplementations();
    }
})();

// Setup mock implementations of functions for development/testing
function setupMockImplementations() {
    console.log("STORAGE: Using mock implementations for storage functions");
    // We'll just use the in-memory objects defined above
}

export async function initializeStorage() {
    try {
        // Use userDataPath for persistent storage
        const userDataPath = app.getPath('userData');
        const dbPath = path.join(userDataPath, 'cognify.db');
        
        console.log(`STORAGE: Initializing database at ${dbPath}`);
        // Ensure directory exists
        await fs.mkdir(path.dirname(dbPath), { recursive: true });
        
        // Open database connection
        db = new Database(dbPath);
        
        // Initialize schema
        initializeDatabaseSchema();
        
        // For mock in-memory vector store
        await getVectorStore();
        
        console.log("STORAGE: Database initialized successfully");
        return true;
    } catch (error) {
        console.error("STORAGE: Failed to initialize database:", error);
        return false;
    }
}

// --- Database Schema ---
function initializeDatabaseSchema() {
    db.transaction(() => {
        // Sessions table
        db.exec(`
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                startTime INTEGER NOT NULL,
                endTime INTEGER NOT NULL,
                createdAt INTEGER NOT NULL,
                metadataJson TEXT
            );
        `);
        
        // Transcripts table
        db.exec(`
            CREATE TABLE IF NOT EXISTS transcripts (
                id TEXT PRIMARY KEY,
                sessionId TEXT NOT NULL,
                text TEXT NOT NULL,
                segmentsJson TEXT,
                metadataJson TEXT,
                FOREIGN KEY (sessionId) REFERENCES sessions(id) ON DELETE CASCADE
            );
        `);
        
        // Notes table
        db.exec(`
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                sessionId TEXT NOT NULL,
                title TEXT,
                content TEXT NOT NULL,
                metadataJson TEXT,
                FOREIGN KEY (sessionId) REFERENCES sessions(id) ON DELETE CASCADE
            );
        `);
        
        // Concepts table
        db.exec(`
            CREATE TABLE IF NOT EXISTS concepts (
                id TEXT PRIMARY KEY,
                term TEXT NOT NULL,
                definition TEXT,
                domain TEXT
            );
        `);
        
        // Session-concepts link table
        db.exec(`
            CREATE TABLE IF NOT EXISTS session_concepts (
                sessionId TEXT NOT NULL,
                conceptId TEXT NOT NULL,
                relationshipsJson TEXT,
                PRIMARY KEY (sessionId, conceptId),
                FOREIGN KEY (sessionId) REFERENCES sessions(id) ON DELETE CASCADE,
                FOREIGN KEY (conceptId) REFERENCES concepts(id) ON DELETE CASCADE
            );
        `);
        
        // Quizzes table
        db.exec(`
            CREATE TABLE IF NOT EXISTS quizzes (
                id TEXT PRIMARY KEY,
                sessionId TEXT NOT NULL,
                title TEXT NOT NULL,
                sourceNoteId TEXT,
                questionsJson TEXT NOT NULL,
                metadataJson TEXT NOT NULL,
                FOREIGN KEY (sessionId) REFERENCES sessions(id) ON DELETE CASCADE
            );
        `);
        
        // Quiz attempts table
        db.exec(`
            CREATE TABLE IF NOT EXISTS quiz_attempts (
                id TEXT PRIMARY KEY,
                quizId TEXT NOT NULL,
                sessionId TEXT NOT NULL,
                answersJson TEXT NOT NULL,
                score REAL NOT NULL,
                attemptedAt TEXT NOT NULL,
                FOREIGN KEY (quizId) REFERENCES quizzes(id) ON DELETE CASCADE,
                FOREIGN KEY (sessionId) REFERENCES sessions(id) ON DELETE CASCADE
            );
        `);
        
        // Create indexes for frequently queried columns
        db.exec(`
            CREATE INDEX IF NOT EXISTS idx_transcripts_sessionId ON transcripts(sessionId);
            CREATE INDEX IF NOT EXISTS idx_notes_sessionId ON notes(sessionId);
            CREATE INDEX IF NOT EXISTS idx_quizzes_sessionId ON quizzes(sessionId);
            CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quizId ON quiz_attempts(quizId);
            CREATE INDEX IF NOT EXISTS idx_quiz_attempts_sessionId ON quiz_attempts(sessionId);
        `);
    })();
    
    console.log("STORAGE: Database schema initialized");
}

// --- Session Management ---
export async function createNewSession(name: string): Promise<Session> {
    const now = Date.now();
    const newSession: Session = {
        id: `session_${now}_${Math.floor(Math.random() * 10000)}`,
        name: name || `Session ${new Date(now).toLocaleString()}`,
        startTime: now,
        endTime: now,
        createdAt: now,
        metadata: {}
    };
    
    // Check if db is initialized
    if (!ensureDbInitialized()) {
        // Fallback to in-memory storage
        sessions[newSession.id] = newSession;
        console.log(`STORAGE: Created new session ${newSession.id} in in-memory store`);
        return newSession;
    }
    
    const stmt = db.prepare(`
        INSERT INTO sessions (id, name, startTime, endTime, createdAt, metadataJson)
        VALUES (?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
        newSession.id,
        newSession.name,
        newSession.startTime,
        newSession.endTime,
        newSession.createdAt,
        JSON.stringify(newSession.metadata)
    );
    
    console.log(`STORAGE: Created new session ${newSession.id}`);
    return newSession;
}

export async function saveSession(session: Session): Promise<boolean> {
    try {
        // Check if db is initialized
        if (!ensureDbInitialized()) {
            // Fallback to in-memory storage
            sessions[session.id] = session;
            console.log(`STORAGE: Saved session ${session.id} to in-memory store`);
            return true;
        }
        
        // Begin transaction
        const result = db.transaction(() => {
            // Save linked data first
            if (session.transcript) {
                saveTranscript(session.id, session.transcript);
            }
            
            if (session.notes) {
                saveNote(session.id, session.notes);
            }
            
            if (session.concepts && session.concepts.length > 0) {
                saveConcepts(session.id, session.concepts);
            }
            
            if (session.quizzes && session.quizzes.length > 0) {
                session.quizzes.forEach(quiz => saveQuizInternal(session.id, quiz));
            }
            
            if (session.quizAttempts && session.quizAttempts.length > 0) {
                session.quizAttempts.forEach(attempt => saveQuizAttempt(session.id, attempt));
            }
            
            // Update the session itself
            const stmt = db.prepare(`
                UPDATE sessions
                SET name = ?, startTime = ?, endTime = ?, metadataJson = ?
                WHERE id = ?
            `);
            
            stmt.run(
                session.name,
                session.startTime,
                session.endTime,
                JSON.stringify(session.metadata),
                session.id
            );
        })();
        
        console.log(`STORAGE: Saved session ${session.id}`);
        return true;
    } catch (error) {
        console.error(`STORAGE: Failed to save session ${session.id}:`, error);
        return false;
    }
}

export async function loadSession(sessionId: string): Promise<Session | null> {
    try {
        // Check if db is initialized
        if (!ensureDbInitialized()) {
            // Fallback to in-memory storage
            const session = sessions[sessionId];
            if (!session) {
                console.log(`STORAGE: No session found with ID ${sessionId} in in-memory store`);
                return null;
            }
            console.log(`STORAGE: Loaded session ${sessionId} from in-memory store`);
            return session;
        }
        
        const stmt = db.prepare(`
            SELECT id, name, startTime, endTime, createdAt, metadataJson
            FROM sessions
            WHERE id = ?
        `);
        
        const sessionRow = stmt.get(sessionId) as any; // Type assertion needed
        
        if (!sessionRow) {
            console.log(`STORAGE: No session found with ID ${sessionId}`);
            return null;
        }
        
        const session: Session = {
            id: sessionRow.id,
            name: sessionRow.name,
            startTime: sessionRow.startTime,
            endTime: sessionRow.endTime,
            createdAt: sessionRow.createdAt,
            metadata: JSON.parse(sessionRow.metadataJson || '{}')
        };
        
        // Load linked data
        session.transcript = await loadTranscriptForSession(sessionId);
        session.notes = await loadNoteForSession(sessionId);
        session.concepts = await loadConceptsForSession(sessionId);
        session.quizzes = await loadQuizzesForSession(sessionId);
        session.quizAttempts = await loadQuizAttemptsForSession(sessionId);
        
        console.log(`STORAGE: Loaded session ${sessionId}`);
        return session;
    } catch (error) {
        console.error(`STORAGE: Failed to load session ${sessionId}:`, error);
        return null;
    }
}

export async function listSessions(): Promise<Pick<Session, 'id' | 'name' | 'createdAt' | 'endTime'>[]> {
    try {
        const stmt = db.prepare(`
            SELECT id, name, createdAt, endTime
            FROM sessions
            ORDER BY endTime DESC
        `);
        
        const rows = stmt.all() as any[];
        return rows;
    } catch (error) {
        console.error("STORAGE: Failed to list sessions:", error);
        return [];
    }
}

export async function deleteSession(sessionId: string): Promise<boolean> {
    try {
        // SQLite CASCADE will handle deleting linked data
        const stmt = db.prepare('DELETE FROM sessions WHERE id = ?');
        const result = stmt.run(sessionId);
        
        console.log(`STORAGE: Deleted session ${sessionId}, changes: ${result.changes}`);
        return result.changes > 0;
    } catch (error) {
        console.error(`STORAGE: Failed to delete session ${sessionId}:`, error);
        return false;
    }
}

// --- Helper Functions for Linked Data ---

function saveTranscript(sessionId: string, transcript: Transcript): void {
    // Check if transcript already exists for this session
    const existingStmt = db.prepare('SELECT id FROM transcripts WHERE sessionId = ?');
    const existing = existingStmt.get(sessionId);
    
    if (existing) {
        // Update existing transcript
        const stmt = db.prepare(`
            UPDATE transcripts
            SET text = ?, segmentsJson = ?, metadataJson = ?
            WHERE sessionId = ?
        `);
        
        stmt.run(
            transcript.text,
            transcript.segments ? JSON.stringify(transcript.segments) : null,
            transcript.metadata ? JSON.stringify(transcript.metadata) : null,
            sessionId
        );
    } else {
        // Insert new transcript
        const stmt = db.prepare(`
            INSERT INTO transcripts (id, sessionId, text, segmentsJson, metadataJson)
            VALUES (?, ?, ?, ?, ?)
        `);
        
        stmt.run(
            transcript.id || uuidv4(),
            sessionId,
            transcript.text,
            transcript.segments ? JSON.stringify(transcript.segments) : null,
            transcript.metadata ? JSON.stringify(transcript.metadata) : null
        );
    }
}

function saveNote(sessionId: string, note: Note): void {
    // Check if note already exists for this session
    const existingStmt = db.prepare('SELECT id FROM notes WHERE sessionId = ?');
    const existing = existingStmt.get(sessionId);
    
    if (existing) {
        // Update existing note
        const stmt = db.prepare(`
            UPDATE notes
            SET title = ?, content = ?, metadataJson = ?
            WHERE sessionId = ?
        `);
        
        stmt.run(
            note.title || null,
            note.content,
            note.metadata ? JSON.stringify(note.metadata) : null,
            sessionId
        );
    } else {
        // Insert new note
        const stmt = db.prepare(`
            INSERT INTO notes (id, sessionId, title, content, metadataJson)
            VALUES (?, ?, ?, ?, ?)
        `);
        
        stmt.run(
            note.id || uuidv4(),
            sessionId,
            note.title || null,
            note.content,
            note.metadata ? JSON.stringify(note.metadata) : null
        );
    }
}

// Helper function to check if database is initialized
function ensureDbInitialized(): boolean {
    if (!db) {
        console.error("STORAGE: Database not initialized, using in-memory fallback");
        return false;
    }
    return true;
}

export function saveConcepts(sessionId: string, concepts: Concept[]): void {
    // Check if db is initialized
    if (!ensureDbInitialized()) {
        // Fallback to in-memory storage
        conceptsBySession[sessionId] = concepts;
        console.log(`STORAGE: Saved ${concepts.length} concepts to in-memory store for session ${sessionId}`);
        return;
    }
    
    // Use a transaction for better performance with multiple inserts
    db.transaction(() => {
        // First, delete existing session-concept links
        db.prepare('DELETE FROM session_concepts WHERE sessionId = ?').run(sessionId);
        
        concepts.forEach(concept => {
            // Check if concept exists in the concepts table
            const existingStmt = db.prepare('SELECT id FROM concepts WHERE id = ?');
            const existing = existingStmt.get(concept.id);
            
            if (!existing) {
                // Insert new concept
                const stmt = db.prepare(`
                    INSERT INTO concepts (id, term, definition, domain)
                    VALUES (?, ?, ?, ?)
                `);
                
                stmt.run(
                    concept.id,
                    concept.term,
                    concept.definition || null,
                    concept.domain || null
                );
            } else {
                // Optionally update existing concept
                const stmt = db.prepare(`
                    UPDATE concepts
                    SET term = ?, definition = ?, domain = ?
                    WHERE id = ?
                `);
                
                stmt.run(
                    concept.term,
                    concept.definition || null,
                    concept.domain || null,
                    concept.id
                );
            }
            
            // Create session-concept link
            const linkStmt = db.prepare(`
                INSERT INTO session_concepts (sessionId, conceptId, relationshipsJson)
                VALUES (?, ?, ?)
            `);
            
            linkStmt.run(
                sessionId,
                concept.id,
                concept.relationships ? JSON.stringify(concept.relationships) : null
            );
        });
    })();
}

// Define function overloads for saveQuiz to handle both cases
export function saveQuiz(quiz: Quiz): void;
export function saveQuiz(sessionId: string, quiz: Quiz): void;
export function saveQuiz(sessionIdOrQuiz: string | Quiz, quizOrUndefined?: Quiz): void {
    // If the first parameter is a Quiz object (no sessionId provided)
    if (typeof sessionIdOrQuiz !== 'string') {
        const quiz = sessionIdOrQuiz;
        // Use a temporary sessionId for quizzes not associated with a session
        const sessionId = "temp_session";
        saveQuizInternal(sessionId, quiz);
    } else {
        // If both sessionId and quiz are provided
        const sessionId = sessionIdOrQuiz;
        const quiz = quizOrUndefined as Quiz;
        saveQuizInternal(sessionId, quiz);
    }
}

// Internal implementation of saveQuiz
function saveQuizInternal(sessionId: string, quiz: Quiz): void {
    // Check if db is initialized
    if (!ensureDbInitialized()) {
        // Fallback to in-memory storage
        quizzes[quiz.id] = quiz;
        console.log(`STORAGE: Saved quiz ${quiz.id} to in-memory store`);
        return;
    }

    // Check if quiz already exists
    const existingStmt = db.prepare('SELECT id FROM quizzes WHERE id = ?');
    const existing = existingStmt.get(quiz.id);
    
    if (existing) {
        // Update existing quiz
        const stmt = db.prepare(`
            UPDATE quizzes
            SET title = ?, sourceNoteId = ?, questionsJson = ?, metadataJson = ?
            WHERE id = ?
        `);
        
        stmt.run(
            quiz.title,
            quiz.sourceNoteId || null,
            JSON.stringify(quiz.questions),
            JSON.stringify(quiz.metadata),
            quiz.id
        );
    } else {
        // Insert new quiz
        const stmt = db.prepare(`
            INSERT INTO quizzes (id, sessionId, title, sourceNoteId, questionsJson, metadataJson)
            VALUES (?, ?, ?, ?, ?, ?)
        `);
        
        stmt.run(
            quiz.id,
            sessionId,
            quiz.title,
            quiz.sourceNoteId || null,
            JSON.stringify(quiz.questions),
            JSON.stringify(quiz.metadata)
        );
    }
}

function saveQuizAttempt(sessionId: string, attempt: QuizAttempt): void {
    // Insert new attempt (attempts are not updated)
    const stmt = db.prepare(`
        INSERT INTO quiz_attempts (id, quizId, sessionId, answersJson, score, attemptedAt)
        VALUES (?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
        uuidv4(), // Generate new ID for attempt
        attempt.quizId,
        sessionId,
        JSON.stringify(attempt.answers),
        attempt.score,
        attempt.attemptedAt
    );
}

async function loadTranscriptForSession(sessionId: string): Promise<Transcript | undefined> {
    const stmt = db.prepare(`
        SELECT id, text, segmentsJson, metadataJson
        FROM transcripts
        WHERE sessionId = ?
    `);
    
    const row = stmt.get(sessionId) as any;
    
    if (!row) return undefined;
    
    return {
        id: row.id,
        text: row.text,
        segments: row.segmentsJson ? JSON.parse(row.segmentsJson) : undefined,
        metadata: row.metadataJson ? JSON.parse(row.metadataJson) : undefined
    };
}

async function loadNoteForSession(sessionId: string): Promise<Note | undefined> {
    const stmt = db.prepare(`
        SELECT id, title, content, metadataJson
        FROM notes
        WHERE sessionId = ?
    `);
    
    const row = stmt.get(sessionId) as any;
    
    if (!row) return undefined;
    
    return {
        id: row.id,
        title: row.title,
        content: row.content,
        metadata: row.metadataJson ? JSON.parse(row.metadataJson) : undefined
    };
}

async function loadConceptsForSession(sessionId: string): Promise<Concept[]> {
    const stmt = db.prepare(`
        SELECT c.id, c.term, c.definition, c.domain, sc.relationshipsJson
        FROM concepts c
        JOIN session_concepts sc ON c.id = sc.conceptId
        WHERE sc.sessionId = ?
    `);
    
    const rows = stmt.all(sessionId) as any[];
    
    return rows.map(row => ({
        id: row.id,
        term: row.term,
        definition: row.definition,
        domain: row.domain,
        relationships: row.relationshipsJson ? JSON.parse(row.relationshipsJson) : undefined
    }));
}

// Add alias for loadConceptsForSession to match import in concepts.ts
export const getConceptsForSession = loadConceptsForSession;

async function loadQuizzesForSession(sessionId: string): Promise<Quiz[]> {
    const stmt = db.prepare(`
        SELECT id, title, sourceNoteId, questionsJson, metadataJson
        FROM quizzes
        WHERE sessionId = ?
    `);
    
    const rows = stmt.all(sessionId) as any[];
    
    return rows.map(row => ({
        id: row.id,
        title: row.title,
        sourceNoteId: row.sourceNoteId,
        questions: JSON.parse(row.questionsJson),
        metadata: JSON.parse(row.metadataJson)
    }));
}

async function loadQuizAttemptsForSession(sessionId: string): Promise<QuizAttempt[]> {
    const stmt = db.prepare(`
        SELECT quizId, answersJson, score, attemptedAt
        FROM quiz_attempts
        WHERE sessionId = ?
    `);
    
    const rows = stmt.all(sessionId) as any[];
    
    return rows.map(row => ({
        quizId: row.quizId,
        answers: JSON.parse(row.answersJson),
        score: row.score,
        attemptedAt: row.attemptedAt
    }));
}

export async function getQuiz(quizId: string): Promise<Quiz | null> {
    // Check if db is initialized
    if (!ensureDbInitialized()) {
        // Fallback to in-memory storage
        const quiz = quizzes[quizId];
        if (!quiz) {
            console.log(`STORAGE: No quiz found with ID ${quizId} in in-memory store`);
            return null;
        }
        console.log(`STORAGE: Loaded quiz ${quizId} from in-memory store`);
        return quiz;
    }
    
    const stmt = db.prepare(`
        SELECT id, title, sourceNoteId, questionsJson, metadataJson
        FROM quizzes
        WHERE id = ?
    `);
    
    const row = stmt.get(quizId) as any;
    
    if (!row) return null;
    
    return {
        id: row.id,
        title: row.title,
        sourceNoteId: row.sourceNoteId,
        questions: JSON.parse(row.questionsJson),
        metadata: JSON.parse(row.metadataJson)
    };
}

// --- In-Memory Vector Store (Legacy from Phase 2) ---
// Keep the mock vector store for now to maintain compatibility
let vectorCollection: any;

export async function getVectorStore() {
    if (vectorCollection) return vectorCollection;
    try {
        vectorCollection = { // Mock collection
            add: async (data: any) => { console.log(`STORAGE Mock Vector Add: ${data?.ids?.length} items`); },
            query: async (data: any) => {
                console.log(`STORAGE Mock Vector Query: k=${data.nResults}`);
                // Return mock DocumentChunk data
                return {
                    ids: [['doc1_chunk_1', 'doc2_chunk_5', 'doc1_chunk_3']],
                    documents: [['Mock context 1...', 'Mock context 2...', 'Mock context 3...']],
                    metadatas: [[{ source: 'doc1' }, { source: 'doc2' }, { source: 'doc1' }]],
                    distances: [[0.1, 0.2, 0.3]] // Example distances
                };
            }
        };
        console.log("STORAGE: Vector store initialized (mock).");
        return vectorCollection;
    } catch (error) {
        console.error("STORAGE: Failed to initialize vector store:", error);
        throw error;
    }
}

export async function addDocumentChunks(chunks: DocumentChunk[], embeddings: number[][]): Promise<void> {
    const collection = await getVectorStore();
    await collection.add({ // Use actual ChromaDB add format
        ids: chunks.map(c => c.id),
        embeddings: embeddings,
        documents: chunks.map(c => c.text),
        metadatas: chunks.map(c => c.metadata)
    });
}

export async function searchSimilarChunks(queryEmbedding: number[], topK: number): Promise<DocumentChunk[]> {
    const collection = await getVectorStore();
    const results = await collection.query({ // Use actual ChromaDB query format
        queryEmbeddings: [queryEmbedding],
        nResults: topK,
        include: ["documents", "metadatas", "distances"] // Ensure necessary fields are included
    });

    // Adapt the results structure from ChromaDB to DocumentChunk array
    // This depends heavily on the actual client library's response format
    if (!results || !results.ids || results.ids.length === 0) return [];

    const searchResults: DocumentChunk[] = [];
    for (let i = 0; i < results.ids[0].length; i++) {
        searchResults.push({
            id: results.ids[0][i],
            documentId: results.metadatas[0][i]?.source || 'unknown', // Assuming 'source' metadata holds doc ID
            text: results.documents[0][i],
            metadata: results.metadatas[0][i]
        });
    }
    return searchResults;
}

// --- Aliases for index.ts compatibility ---

// Alias for saving Session data for index.ts
export async function saveSessionData(sessionData: any): Promise<boolean> {
    try {
        // Convert sessionData to Session type if necessary
        if (!sessionData.id) {
            sessionData.id = `session_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        }
        if (!sessionData.createdAt) {
            sessionData.createdAt = Date.now();
        }
        
        return await saveSession(sessionData);
    } catch (error) {
        console.error("STORAGE: Failed to save session data:", error);
        return false;
    }
}

// Alias for loading Session data for index.ts
export async function loadSessionData(sessionId: string): Promise<any> {
    try {
        return await loadSession(sessionId);
    } catch (error) {
        console.error("STORAGE: Failed to load session data:", error);
        return null;
    }
} 