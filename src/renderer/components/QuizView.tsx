import React, { useState } from 'react';
import { Quiz, QuizQuestion, QuestionType } from '../../shared/types';

interface QuizViewProps {
  quiz: Quiz | null;
  onQuizComplete?: (score: number) => void;
}

const QuizView: React.FC<QuizViewProps> = ({ quiz, onQuizComplete }) => {
  const [userAnswers, setUserAnswers] = useState<Record<string, string | boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [results, setResults] = useState<{ score: number; results: Record<string, boolean> } | null>(null);

  if (!quiz) {
    return (
      <div className="QuizView">
        <h2>Quiz</h2>
        <p>No quiz available. Generate a quiz first.</p>
      </div>
    );
  }

  const handleAnswerChange = (questionId: string, answer: string | boolean) => {
    setUserAnswers(prev => ({
      ...prev,
      [questionId]: answer
    }));
  };

  const handleSubmitQuiz = async () => {
    // Check if all questions are answered
    const answeredQuestions = Object.keys(userAnswers).length;
    if (answeredQuestions < quiz.questions.length) {
      const remaining = quiz.questions.length - answeredQuestions;
      alert(`Please answer all questions. ${remaining} question${remaining > 1 ? 's' : ''} remaining.`);
      return;
    }

    try {
      const quizResults = await window.api.evaluateQuiz(quiz.id, userAnswers);
      setResults(quizResults);
      setSubmitted(true);
      
      if (onQuizComplete) {
        onQuizComplete(quizResults.score);
      }
    } catch (error) {
      console.error('Error evaluating quiz:', error);
      alert('Failed to evaluate quiz.');
    }
  };

  const handleRetakeQuiz = () => {
    setUserAnswers({});
    setSubmitted(false);
    setResults(null);
  };

  // Render a single question based on its type
  const renderQuestion = (question: QuizQuestion, index: number) => {
    const isAnswered = userAnswers[question.id] !== undefined;
    const isCorrect = submitted && results?.results[question.id];
    
    // Style based on submission status
    const questionStyle = {
      padding: '15px',
      marginBottom: '20px',
      border: '1px solid #ccc',
      borderRadius: '4px',
      backgroundColor: !submitted ? 'white' : 
                      isCorrect ? 'rgba(75, 181, 67, 0.1)' : 'rgba(181, 67, 67, 0.1)'
    };

    return (
      <div key={question.id} style={questionStyle}>
        <h3>Question {index + 1}</h3>
        <p><strong>{question.questionText}</strong></p>
        
        {/* Different UI based on question type */}
        {question.type === QuestionType.MultipleChoice && (
          <div className="options">
            {question.options?.map((option, i) => (
              <div key={i} className="option">
                <label>
                  <input 
                    type="radio" 
                    name={`question_${question.id}`}
                    value={option}
                    checked={userAnswers[question.id] === option}
                    onChange={() => handleAnswerChange(question.id, option)}
                    disabled={submitted}
                  />
                  {option}
                </label>
              </div>
            ))}
          </div>
        )}

        {question.type === QuestionType.TrueFalse && (
          <div className="options">
            <label>
              <input 
                type="radio" 
                name={`question_${question.id}`}
                checked={userAnswers[question.id] === true}
                onChange={() => handleAnswerChange(question.id, true)}
                disabled={submitted}
              />
              True
            </label>
            <label style={{ marginLeft: '20px' }}>
              <input 
                type="radio" 
                name={`question_${question.id}`}
                checked={userAnswers[question.id] === false}
                onChange={() => handleAnswerChange(question.id, false)}
                disabled={submitted}
              />
              False
            </label>
          </div>
        )}

        {(question.type === QuestionType.ShortAnswer || question.type === QuestionType.FillInBlank) && (
          <div className="short-answer">
            <input 
              type="text"
              value={userAnswers[question.id] as string || ''}
              onChange={(e) => handleAnswerChange(question.id, e.target.value)}
              disabled={submitted}
              placeholder="Enter your answer"
              style={{ width: '100%', padding: '8px', marginTop: '10px' }}
            />
          </div>
        )}

        {/* Show explanation after submission */}
        {submitted && (
          <div className="explanation" style={{ marginTop: '10px', fontSize: '0.9em' }}>
            <p><strong>Correct Answer:</strong> {
              question.type === QuestionType.TrueFalse
                ? question.correctAnswer ? 'True' : 'False'
                : question.correctAnswer as string
            }</p>
            {question.explanation && (
              <p><strong>Explanation:</strong> {question.explanation}</p>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="QuizView">
      <h2>{quiz.title}</h2>
      <div className="quiz-metadata">
        <p>Difficulty: {quiz.metadata.difficulty}</p>
        {quiz.metadata.focusConcepts && quiz.metadata.focusConcepts.length > 0 && (
          <p>Focus: {quiz.metadata.focusConcepts.join(', ')}</p>
        )}
        {submitted && results && (
          <div className="quiz-results" style={{ margin: '15px 0', padding: '10px', backgroundColor: '#f5f5f5', borderRadius: '4px' }}>
            <h3>Your Score: {results.score}%</h3>
            <p>You answered {Object.values(results.results).filter(Boolean).length} out of {quiz.questions.length} questions correctly.</p>
          </div>
        )}
      </div>

      <div className="quiz-questions">
        {quiz.questions.map((question, index) => renderQuestion(question, index))}
      </div>

      <div className="quiz-controls" style={{ marginTop: '20px' }}>
        {!submitted ? (
          <button 
            onClick={handleSubmitQuiz}
            disabled={Object.keys(userAnswers).length < quiz.questions.length}
          >
            Submit Quiz
          </button>
        ) : (
          <button onClick={handleRetakeQuiz}>
            Retake Quiz
          </button>
        )}
      </div>
    </div>
  );
};

export default QuizView; 