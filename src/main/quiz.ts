import { llmContext } from './llm'; // Assume LLM is initialized
import { Quiz, QuizQuestion, QuestionType } from '../shared/types';
import { saveQuiz, getQuiz } from './storage'; // DB interaction

// For generating unique IDs (in production, consider a library like uuid)
function generateId(): string {
    return `quiz_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

export async function generateQuiz(
    sourceText: string, // Can be notes content or transcript
    difficulty: 'easy' | 'medium' | 'hard' = 'medium',
    numQuestions: number = 5,
    focusConcepts?: string[]
): Promise<Quiz | null> {
    if (!llmContext) throw new Error("LLM not initialized");

    const session = llmContext.createSession();
    // Complex prompt engineering needed here!
    const prompt = `Generate a ${difficulty} quiz with ${numQuestions} questions based on the following text. Include a mix of multiple-choice, true/false, and short-answer questions. For each question, provide the question text, options (if applicable), the correct answer, and a brief explanation.
${focusConcepts ? `Focus primarily on these concepts: ${focusConcepts.join(', ')}.\n` : ''}
Format the output strictly as JSON conforming to this structure:
{
  "questions": [
    {
      "type": "multiple_choice | true_false | short_answer",
      "questionText": "...",
      "options": ["...", "..."], // Only for multiple_choice
      "correctAnswer": "...", // or true/false for true_false
      "explanation": "..."
    }
    // ... more questions
  ]
}

Source Text:
---
${sourceText.substring(0, 3000)} // Limit context size for prompt
---

Quiz JSON:
`;

    try {
        const result = await session.prompt(prompt);
        // Very careful parsing needed here - LLMs might not perfectly adhere to JSON structure
        let parsedResult: { questions: Omit<QuizQuestion, 'id'>[] };
        try {
            // Find the JSON block (simple example, needs more robustness)
            const jsonStart = result.indexOf('{');
            const jsonEnd = result.lastIndexOf('}');
            if (jsonStart === -1 || jsonEnd === -1) throw new Error("No valid JSON found in LLM response.");
            const jsonString = result.substring(jsonStart, jsonEnd + 1);
            parsedResult = JSON.parse(jsonString);
        } catch (parseError) {
             console.error("Quiz: Failed to parse LLM response as JSON:", parseError, "\nRaw Response:\n", result);
             throw new Error("LLM generated invalid JSON for the quiz.");
        }

        if (!parsedResult || !Array.isArray(parsedResult.questions) || parsedResult.questions.length === 0) {
             throw new Error("LLM response did not contain valid questions array.");
        }

        const quiz: Quiz = {
            id: generateId(),
            title: `Quiz on ${focusConcepts ? focusConcepts[0] : 'Lecture Content'}`,
            questions: parsedResult.questions.map((q, index) => ({ ...q, id: `${index + 1}` })), // Add simple IDs
            metadata: {
                generatedAt: new Date().toISOString(),
                difficulty: difficulty,
                focusConcepts: focusConcepts
            }
        };

        await saveQuiz(quiz); // Save to DB
        return quiz;

    } catch (error) {
        console.error("Quiz: Failed to generate quiz:", error);
        return null; // Return null or throw error as appropriate
    }
}

export function evaluateQuiz(quiz: Quiz, userAnswers: Record<string, string | boolean>): { score: number; results: Record<string, boolean> } {
    let correctCount = 0;
    const results: Record<string, boolean> = {};

    quiz.questions.forEach(q => {
        const userAnswer = userAnswers[q.id];
        let isCorrect = false;
        if (q.type === QuestionType.TrueFalse) {
            isCorrect = userAnswer === q.correctAnswer;
        } else if (q.type === QuestionType.MultipleChoice || q.type === QuestionType.FillInBlank || q.type === QuestionType.ShortAnswer) {
            // Simple case-insensitive comparison for text - needs refinement for short answers
            isCorrect = typeof userAnswer === 'string' && typeof q.correctAnswer === 'string' &&
                        userAnswer.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
        }
        results[q.id] = isCorrect;
        if (isCorrect) {
            correctCount++;
        }
    });

    const score = (correctCount / quiz.questions.length) * 100;
    // TODO: Save QuizAttempt to DB
    return { score: Math.round(score), results };
} 