import React, { useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { LLMSessionInterface, requestLLMSession } from "../utils/llm";

interface QuestionViewProps {
    llmPath: string | undefined;
}

interface AnswerBoxProps {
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

export default function QuestionView() {
    const [questionPrompt, setQuestionPrompt] = useState<string>("");
    const [answers, setAnswers] = useState<
        { key: string; props: AnswerBoxProps }[]
    >([]);
    const [latestAnswer, setLatestAnswer] = useState<{
        done: boolean;
        props: AnswerBoxProps | undefined;
    }>({ done: false, props: undefined });

    const llmSession = useRef<LLMSessionInterface>(null);
    function getLLMSession() {
        if (llmSession.current) return llmSession.current;
        // console.log("Creating session!");
        const session = requestLLMSession((chunk: string) => {
            // console.log("QuestionView received chunk ", chunk);
            if (chunk)
                setLatestAnswer(({ props }) => ({
                    done: false,
                    props: props && {
                        ...props,
                        answer: props.answer + chunk,
                    },
                }));
            else setLatestAnswer(({ props }) => ({ done: true, props }));
        });
        llmSession.current = session;
        return session;
    }
    void getLLMSession();
    function handleDeleteSession() {
        if (llmSession.current) {
            llmSession.current.delete_session();
            llmSession.current = null;
        }
    }

    useEffect(() => handleDeleteSession, []); // delete session on unmount

    const onSubmitQuestion = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (questionPrompt) {
            if (!latestAnswer.done)
                throw new Error(
                    "Submitted question but latestAnswer is defined. User should not have been allowed to submit a prompt without the previous prompt finishing."
                );
            setQuestionPrompt("");
            if (latestAnswer.props)
                setAnswers(answers => [...answers, {key: uuidv4(), props: latestAnswer.props!}]);
            setLatestAnswer({ done: false, props: {question: questionPrompt, answer: "" }});
            getLLMSession().prompt(questionPrompt);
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
                    disabled={!latestAnswer.done}
                    value={"Enter"}
                />
            </form>
            <div id="question-answers-wrapper">
                {answers.map(({ key, props }) => (
                    <AnswerBox key={key} {...props} />
                ))}
                {latestAnswer.props && <AnswerBox {...latestAnswer.props} />}
            </div>
        </div>
    );
}
