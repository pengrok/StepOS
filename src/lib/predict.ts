import type { PagingTrace, SchedulingTrace } from "../engine";

// 먼저 예측하기: 다음 단계로 넘어가기 전에 결과를 먼저 고르게 한다. 정답은 엔진의 다음 단계다.

export type Question = { prompt: string; choices: { key: string; label: string }[]; answer: string; answerLabel: string };

// 단계 i에서 i+1로 넘어갈 때의 질문. 고를 것이 하나뿐이면 묻지 않는다(null).
export function schedQuestion(trace: SchedulingTrace, i: number): Question | null {
  const next = trace.steps[i + 1];
  if (!next || next.running === null) return null;
  const T = next.time;
  const cands = trace.processes.filter((p) => p.arrival <= T && p.completion > T);
  if (cands.length < 2) return null;
  return {
    prompt: `시각 ${T}부터 CPU를 쓰는 프로세스는?`,
    choices: cands.map((p) => ({ key: p.id, label: p.id })),
    answer: next.running,
    answerLabel: next.running,
  };
}

export function pagingQuestion(trace: PagingTrace, i: number): Question | null {
  const next = trace.steps[i + 1];
  if (!next) return null;
  const frames = trace.steps[i].frames;
  const choices = [{ key: "hit", label: "적중: 프레임 그대로" }];
  if (frames.includes(null)) choices.push({ key: "empty", label: "부재: 빈 프레임에 넣음" });
  else for (const f of frames) choices.push({ key: `victim:${f}`, label: `부재: 페이지 ${f} 내보냄` });
  const answer = next.hit ? "hit" : next.victim === null ? "empty" : `victim:${next.victim}`;
  return {
    prompt: `다음 참조는 페이지 ${next.page}입니다. 어떻게 될까요?`,
    choices,
    answer,
    answerLabel: choices.find((c) => c.key === answer)!.label,
  };
}
