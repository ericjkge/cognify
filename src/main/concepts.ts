import { llmContext } from './llm'; // Assume LLM is initialized
import { Concept } from '../shared/types';
import { saveConcepts, getConceptsForSession } from './storage'; // DB interaction

// Placeholder STEM Lexicon (could be a larger JSON or DB)
const STEM_LEXICON: Record<string, { domain: string }> = {
    "calculus": { domain: "math" },
    "derivative": { domain: "math" },
    "integral": { domain: "math" },
    "newton's laws": { domain: "physics" },
    "force": { domain: "physics" },
    "mass": { domain: "physics" },
    "acceleration": { domain: "physics" },
    "data structure": { domain: "cs" },
    "algorithm": { domain: "cs" },
};

function normalizeTerm(term: string): string {
    return term.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
}

export async function extractConcepts(text: string): Promise<Concept[]> {
    if (!llmContext) throw new Error("LLM not initialized");
    const session = llmContext.createSession();
    const prompt = `Extract the key technical concepts (nouns or noun phrases) from the following text. For each concept, provide a brief definition if possible. List concepts one per line.

Text:
---
${text}
---

Concepts (Format: Concept Term | Definition):
`;
    let extractedConcepts: Concept[] = [];
    try {
        const result = await session.prompt(prompt);
        const lines = result.split('\n').filter((line: string) => line.trim() !== '');
        extractedConcepts = lines.map((line: string) => {
            const parts = line.split('|');
            const term = parts[0].trim();
            const definition = parts.length > 1 ? parts[1].trim() : undefined;
            const id = normalizeTerm(term);
            const lexiconEntry = STEM_LEXICON[id];
            return {
                id: id,
                term: term,
                definition: definition,
                domain: lexiconEntry?.domain || 'general', // Get domain from lexicon
            };
        }).filter((c: Concept) => c.id); // Ensure ID is valid

        // Add linking step
        extractedConcepts = await linkConcepts(extractedConcepts, text);

    } catch (error) {
        console.error("Concepts: Failed to extract concepts:", error);
    }
    return extractedConcepts;
}

// Very basic linking - could be LLM based or co-occurrence
async function linkConcepts(concepts: Concept[], contextText: string): Promise<Concept[]> {
    if (concepts.length < 2) return concepts; // Need at least 2 concepts to link

    console.log("Concepts: Attempting to link concepts (mock - simple relatedness)...");
    // Mock: Just add a 'related' link between sequential concepts for demo
    for(let i = 0; i < concepts.length - 1; i++) {
        if (!concepts[i].relationships) concepts[i].relationships = [];
        concepts[i].relationships?.push({ targetConceptId: concepts[i+1].id, type: 'related' });
    }
    // A real implementation would use LLM prompting like:
    // "What is the relationship between ${conceptA.term} and ${conceptB.term} in the context: ${snippet}?"
    // Or analyze co-occurrence frequency/proximity.
    return concepts;
}

export async function processAndSaveConcepts(text: string, sessionId: string): Promise<Concept[]> {
    const concepts = await extractConcepts(text);
    if (concepts.length > 0) {
        await saveConcepts(sessionId, concepts); // Save to DB
    }
    return concepts;
} 