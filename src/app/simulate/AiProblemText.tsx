"use client";

import { useEffect, useState } from "react";
import type { ProblemSpec } from "@/lib/schema";
import { requestExplain } from "@/lib/aiClient";

// 수치만 바꾼 변형 문제의 문제 글. 수치는 코드가 정하고 정답은 엔진이 계산한다.
// AI는 이 조건으로 글만 쓰고, 서버가 조건이 빠짐없이 들어갔는지 확인한 뒤 보내 준다.
export default function AiProblemText({ spec }: { spec: ProblemSpec }) {
  const [state, setState] = useState<{ s: "loading" } | { s: "done"; text: string } | { s: "error"; message: string }>({ s: "loading" });

  useEffect(() => {
    let alive = true;
    requestExplain({ type: "problem", spec }).then((r) => {
      if (alive) setState(r.ok ? { s: "done", text: r.text } : { s: "error", message: r.message });
    });
    return () => {
      alive = false;
    };
  }, [spec]);

  return (
    <div className="mt-4 border-l-4 border-marker bg-paper p-4" aria-live="polite">
      <p className="text-sm font-bold">AI가 쓴 문제</p>
      {state.s === "loading" && <p className="mt-1 text-pencil">AI가 문제 글을 쓰는 중…</p>}
      {state.s === "done" && (
        <>
          <p className="mt-1 whitespace-pre-line leading-relaxed">{state.text}</p>
          <p className="mt-2 text-xs text-pencil">
            수치는 코드가 무작위로 정했고, 정답은 엔진이 계산합니다. AI는 문제 글만 썼고, 조건이 빠짐없이 들어갔는지 확인했습니다.
          </p>
        </>
      )}
      {state.s === "error" && <p className="mt-1 text-sm text-pencil">{state.message} 아래 표의 조건으로 풀면 됩니다.</p>}
    </div>
  );
}
