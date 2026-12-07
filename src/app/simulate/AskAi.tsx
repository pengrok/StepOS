"use client";

import { useState, type FormEvent } from "react";
import type { ProblemSpec } from "@/engine";
import { requestExplain } from "@/lib/aiClient";
import { Btn } from "./ui";

// 지금 보는 단계를 AI가 설명하거나(AI 설명 듣기), 학생 질문에 답한다.
// 답의 근거는 서버가 엔진으로 다시 계산한 사실뿐이다.
export default function AskAi({ spec, step }: { spec: ProblemSpec; step: number }) {
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<{ step: number; q: string; a: string }[]>([]);
  const [explained, setExplained] = useState<Record<number, string>>({});
  const [pending, setPending] = useState<"explain" | "ask" | null>(null);
  const [error, setError] = useState<{ step: number; message: string } | null>(null);

  // 답을 기다리는 동안 단계를 옮겨도 요청한 단계에 붙인다
  const explain = async () => {
    if (pending) return;
    const at = step;
    setPending("explain");
    setError(null);
    const r = await requestExplain({ type: "walkthrough", spec, step: at });
    setPending(null);
    if (!r.ok) return setError({ step: at, message: r.message });
    setExplained((x) => ({ ...x, [at]: r.text }));
  };

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || pending) return;
    const at = step;
    setPending("ask");
    setError(null);
    // 같은 단계에서 앞서 주고받은 질문과 답을 함께 보내 이어서 물을 수 있게 한다 (최근 3개)
    const history = answers
      .filter((x) => x.step === at)
      .slice(-3)
      .map(({ q, a }) => ({ q, a }));
    const r = await requestExplain({ type: "step", spec, step: at, question: q, history });
    setPending(null);
    if (!r.ok) return setError({ step: at, message: r.message });
    setAnswers((xs) => [...xs, { step: at, q, a: r.text }]);
    setQuestion("");
  };

  const shown = answers.filter((x) => x.step === step);
  const explanation = explained[step];
  return (
    <div className="mt-5">
      {explanation ? (
        <div className="animate-rise border-t border-grid pt-3 text-sm leading-relaxed">
          <p className="font-bold">AI 설명</p>
          <p className="mt-1 whitespace-pre-line">{explanation}</p>
        </div>
      ) : (
        <Btn onClick={explain} disabled={pending !== null} className="px-3 py-1.5 text-sm">
          {pending === "explain" ? "AI가 설명을 쓰는 중…" : "AI 설명 듣기"}
        </Btn>
      )}

      <form className="mt-4 flex gap-2" onSubmit={ask}>
        <label htmlFor="ask" className="sr-only">
          이 단계에 대해 AI에게 질문하기
        </label>
        <input
          id="ask"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          autoComplete="off"
          placeholder="이 단계에서 궁금한 점을 AI에게 묻기"
          className="min-w-0 flex-1 border border-pencil/40 bg-paper px-3 py-2 text-sm"
        />
        <Btn type="submit" disabled={pending !== null || !question.trim()} className="shrink-0 px-3 text-sm">
          {pending === "ask" ? "답하는 중…" : "묻기"}
        </Btn>
      </form>
      {error?.step === step && (
        <p role="alert" className="mt-2 text-sm text-fault">
          {error.message}
        </p>
      )}
      {shown.length > 0 && (
        <div className="mt-3 space-y-3 text-sm leading-relaxed">
          {shown.map((x, k) => (
            <div key={k} className="animate-rise border-t border-grid pt-3">
              <p className="font-medium">질문: {x.q}</p>
              <p className="mt-1 whitespace-pre-line">
                <span className="font-bold">AI</span> {x.a}
              </p>
            </div>
          ))}
        </div>
      )}
      {(explanation || shown.length > 0) && (
        <p className="mt-3 text-xs text-pencil">AI가 쓴 글입니다. 수치는 아래 해설(엔진 값)로 확인하세요.</p>
      )}
    </div>
  );
}
