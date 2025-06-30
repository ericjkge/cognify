import React, { useEffect, useState } from "react";
import { v4 as uuidv4 } from "uuid";

interface QuestionViewProps {
    llmPath: string | undefined
}

interface AnswerBoxProps {
    key: string;
    question: string;
    answer: string;
}

function AnswerBox({ question, answer }: AnswerBoxProps) {
    return (
        <div>
            <p>
                <b>Q: </b>
                {question}
            </p>
            <p>
                <b>A: </b>
                {answer}
            </p>
            <hr />
        </div>
    );
}

export default function QuestionView({llmPath}: QuestionViewProps) {
    const [questionPrompt, setQuestionPrompt] = useState<string>("");
    const [answers, setAnswers] = useState<AnswerBoxProps[]>([]);
    const [readyForQuestion, setReadyForQuestion] = useState<boolean>(true);

    useEffect(() => {
        window.api.loadQuestionModel(llmPath || '');
    }, [llmPath]);

    useEffect(() => {
        // Set up IPC listener for responses
        const handleResponse = (response: string) => {
            setAnswers((val) =>
                val.map((elm) => {
                    if (val[val.length - 1].key === elm.key) {
                        let new_answer = elm.answer + response;

                        // Naive check: see if it ends with \n\n>
                        if (new_answer.endsWith("\n\n> ")) {
                            new_answer = new_answer.slice(0, -4);
                            setReadyForQuestion(true);
                        }
                        return {
                            ...elm,
                            answer: new_answer,
                        };
                    }
                    return elm;
                })
            );
        };

        const cleanup = window.api.onQuestionResponse(handleResponse);
        return cleanup;
    }, [answers.length]);

    const onSubmitQuestion = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (questionPrompt) {
            const currentKey = uuidv4();
            setQuestionPrompt("");
            setAnswers((val) => [
                ...val,
                { key: currentKey, question: questionPrompt, answer: "" },
            ]);
            setReadyForQuestion(false);

            // Send question to main process using the exposed API
            window.api.askQuestion(questionPrompt);
        }
    };

    return (
        <div id="question-wrapper">
            <h1>Ask questions</h1>
            <form
                id="question-input-wrapper"
                onSubmit={(e) => onSubmitQuestion(e)}
            >
                <input
                    id="question-prompt"
                    type="text"
                    value={questionPrompt}
                    onChange={(e) => setQuestionPrompt(e.target.value)}
                />
                <input
                    id="question-submit"
                    type="submit"
                    disabled={!readyForQuestion}
                    value={"Enter"}
                />
            </form>
            <div id="question-answers-wrapper">
                {answers.map((ans) => (
                    <AnswerBox {...ans} />
                ))}
            </div>
        </div>
    );
}
