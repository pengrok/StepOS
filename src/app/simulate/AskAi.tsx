"use client";

import { useState, type FormEvent } from "react";
import type { ProblemSpec } from "@/engine";
import { requestExplain } from "@/lib/aiClient";
import { Btn } from "./ui";

// 지금 보는 단계에 대해 AI에게 묻는다. 답의 근거는 서버가 엔진으로 다시 계산한 사실뿐이다.
export default function AskAi({ spec, step }: { spec: ProblemSpec; step: number }) {
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState<{ step: number; q: string; a: string }[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ step: number; message: string } | null>(null);

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || pending) return;
    const at = step; // 답을 기다리는 동안 단계를 옮겨도 물어본 단계에 붙인다
    setPending(true);
    setError(null);
    const r = await requestExplain({ type: "step", spec, step: at, question: q });
    setPending(false);
    if (!r.ok) return setError({ step: at, message: r.message });
    setAnswers((xs) => [...xs, { step: at, q, a: r.text }]);
    setQuestion("");
  };

  const shown = answers.filter((x) => x.step === step);
  return (
    <div className="mt-5">
      <form className="flex gap-2" onSubmit={ask}>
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
        <Btn type="submit" disabled={pending || !question.trim()} className="shrink-0 px-3 text-sm">
          {pending ? "답하는 중…" : "묻기"}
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
          <p className="text-xs text-pencil">AI 답변입니다. 수치는 아래 해설(엔진 값)로 확인하세요.</p>
        </div>
      )}
    </div>
  );
}
