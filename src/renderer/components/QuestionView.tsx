import React, { useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { LLMSessionInterface, requestLLMSession } from "../utils/llm";
import clsx from "clsx";

interface AnswerBoxInfo {
    question: string;
    answer: string;
}

interface AnswerBoxProps extends AnswerBoxInfo {
    isGenerating?: boolean;
}

function AnswerBox({ question, answer, isGenerating = false }: AnswerBoxProps) {
    return (
        <div>
            <div className="flex flex-row-reverse">
                <p className="m-2 inline-block bg-sky-200 rounded-2xl px-4 py-2">
                    {question}
                </p>
            </div>
            <div className="m-2 divx-6 py-2">
                <p>{answer}</p>
                {isGenerating && (
                    <div className="flex justify-center-safe mt-2">
                        <p className="ml-2 text-gray-500">Generating</p>
                        <div className="animate-spin h-5 w-5 border-2 border-sky-500 rounded-full border-t-transparent align-middle ml-2"></div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function QuestionView() {
    const [questionPrompt, setQuestionPrompt] = useState<string>("");
    const [answers, setAnswers] = useState<
        { key: string; info: AnswerBoxInfo }[]
    >([]);
    const [latestAnswer, setLatestAnswer] = useState<{
        done: boolean;
        info: AnswerBoxInfo | undefined;
    }>({
        done: false,
        info: undefined,
    });

    const llmSession = useRef<LLMSessionInterface>(null);

    // Autoscroll logic:
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const wasAtBottom = useRef<boolean>(true);

    const isAtBottom = () => {
        const container = scrollContainerRef.current;
        if (!container) return true;

        const { scrollTop, scrollHeight, clientHeight } = container;
        return scrollTop + clientHeight >= scrollHeight - 10; // 10px tolerance
    };

    const scrollToBottom = () => {
        if (scrollContainerRef.current) {
            const container = scrollContainerRef.current;
            container.scrollTop = container.scrollHeight;
        }
    };

    const autoScrollIfNeeded = () => {
        if (wasAtBottom.current) scrollToBottom();
    };

    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container) return;

        const handleScroll = () => {
            wasAtBottom.current = isAtBottom();
        };

        container.addEventListener("scroll", handleScroll);
        return () => container.removeEventListener("scroll", handleScroll);
    }, []);

    useEffect(() => {
        autoScrollIfNeeded();
    }, [latestAnswer]);

    function getLLMSession() {
        if (llmSession.current) return llmSession.current;
        console.log("[QuestionView] Creating LLM session");
        const session = requestLLMSession((chunk: string) => {
            // console.log("QuestionView received chunk ", chunk);
            if (chunk)
                setLatestAnswer(({ info }) => ({
                    done: false,
                    info: info && {
                        ...info,
                        answer: info.answer + chunk,
                    },
                }));
            else setLatestAnswer(({ info }) => ({ done: true, info }));
        });
        llmSession.current = session;
        return session;
    }
    void getLLMSession(); // For now, don't retrieve session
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
            if (latestAnswer.info)
                setAnswers((answers) => [
                    ...answers,
                    { key: uuidv4(), info: latestAnswer.info! },
                ]);

            scrollToBottom();
            wasAtBottom.current = true;
            setLatestAnswer({
                done: false,
                info: { question: questionPrompt, answer: "" },
            });
            getLLMSession().prompt(questionPrompt);
        }
    };

    return (
        <div className="px-12 w-full h-full">
            <div className="flex flex-col h-full">
                <h1 className="text-center font-bold text-3xl mb-2">
                    Ask questions
                </h1>
                <div
                    ref={scrollContainerRef}
                    className="bg-white border-2 border-gray-300 rounded-md p-1 pb-24 my-2 grow overflow-y-auto"
                >
                    {answers.map(({ key, info }) => (
                        <AnswerBox key={key} {...info} />
                    ))}
                    {latestAnswer.info && (
                        <AnswerBox
                            {...latestAnswer.info}
                            isGenerating={!latestAnswer.done}
                        />
                    )}
                </div>
            </div>
            <form
                className="absolute bottom-16 left-24 right-24 z-10 bg-white border border-gray-300 rounded-lg shadow-lg flex flex-row overflow-hidden"
                onSubmit={(e) => onSubmitQuestion(e)}
            >
                <input
                    className={clsx(
                        "flex-1 px-4 py-3 border-none outline-none bg-transparent",
                        "placeholder-gray-400 text-gray-700"
                    )}
                    type="text"
                    placeholder="Ask a question..."
                    value={questionPrompt}
                    onChange={(e) => setQuestionPrompt(e.target.value)}
                />
                <input
                    className={clsx(
                        "px-6 py-3 bg-blue-500 text-white font-medium transition-colors",
                        "hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2",
                        "disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed"
                    )}
                    type="submit"
                    value="Ask"
                    disabled={questionPrompt === "" || !latestAnswer.done}
                />
            </form>
        </div>
    );
}
