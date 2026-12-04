"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { simulate, type PagingTrace, type ProblemSpec, type SchedulingTrace } from "@/engine";
import { describePagingStep, describeSchedStep } from "@/lib/describe";
import { explainPagingStep, explainSchedStep, type Explanation } from "@/lib/explain";
import { pagingQuestion, schedQuestion, type Question } from "@/lib/predict";
import { PROCESS_COLORS, simulateUrl, type SimulateMode } from "@/lib/samples";
import { makeVariant } from "@/lib/variant";
import CheckAnswer from "./CheckAnswer";
import Compare from "./Compare";
import ProblemCard from "./ProblemCard";
import { ALG_NAME, Btn, fmtNum } from "./ui";

const SPEEDS = [
  { label: "느리게", ms: 1800 },
  { label: "보통", ms: 1100 },
  { label: "빠르게", ms: 550 },
];

export default function Simulator({ spec, mode }: { spec: ProblemSpec; mode: SimulateMode }) {
  const router = useRouter();
  const trace = useMemo(() => simulate(spec), [spec]);
  const total = trace.steps.length;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1100);
  // check 모드는 내 풀이를 확인하거나 건너뛸 때까지 정답 애니메이션을 숨긴다
  const [revealed, setRevealed] = useState(mode === "view");
  const [predict, setPredict] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; picked: string; answer: string } | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const simRef = useRef<HTMLElement>(null);
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});

  useEffect(() => {
    if (!playing || i >= total - 1) return;
    const id = setTimeout(() => {
      setI(i + 1);
      if (i + 1 >= total - 1) setPlaying(false);
    }, speed);
    return () => clearTimeout(id);
  }, [playing, i, total, speed]);

  const go = (n: number) => {
    setPlaying(false);
    setQuestion(null);
    setI(Math.max(0, Math.min(total - 1, n)));
  };
  const jump = (n: number) => {
    go(n);
    simRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // 예측 모드에서는 다음 단계를 보여 주기 전에 먼저 고르게 한다
  const next = () => {
    if (i >= total - 1) return;
    if (predict) {
      const q = trace.kind === "scheduling" ? schedQuestion(trace, i) : pagingQuestion(trace, i);
      if (q) {
        setPlaying(false);
        setFeedback(null);
        setQuestion(q);
        return;
      }
    }
    go(i + 1);
  };
  const answer = (key: string) => {
    if (!question) return;
    const ok = key === question.answer;
    setScore((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1 }));
    setFeedback({ ok, picked: question.choices.find((c) => c.key === key)!.label, answer: question.answerLabel });
    go(i + 1);
  };
  const togglePredict = () => {
    setPredict((p) => !p);
    setPlaying(false);
    setQuestion(null);
    setFeedback(null);
  };

  // 키보드 ← →로 단계 이동 (입력 칸에 있을 때는 제외)
  useEffect(() => {
    keyHandler.current = (e) => {
      if (!revealed || e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(i - 1);
      }
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const lines =
    trace.kind === "scheduling"
      ? describeSchedStep(trace.steps[i], spec.kind === "scheduling" ? spec.quantum : undefined)
      : describePagingStep(trace.steps[i]);
  const explanation =
    trace.kind === "scheduling" && spec.kind === "scheduling"
      ? explainSchedStep(spec, trace, i)
      : trace.kind === "paging" && spec.kind === "paging"
        ? explainPagingStep(spec, trace, i)
        : null;
  const stepLabel =
    trace.kind === "scheduling" ? `시각 ${trace.steps[i].time}` : `참조 ${i + 1}번째 (페이지 ${trace.steps[i].page})`;
  const atEnd = i === total - 1;
  const newVariant = () => router.push(simulateUrl(makeVariant(spec, Date.now() % 2147483647), "check"));

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <Link href="/" className="text-lg font-bold tracking-tight">
          스텝OS
        </Link>
        <p className="text-pencil">
          {ALG_NAME[spec.algorithm]}
          {spec.kind === "scheduling" && spec.algorithm === "RR" && `, 타임 퀀텀 ${spec.quantum}`}
          {spec.kind === "paging" && `, 프레임 ${spec.frames}개`}
        </p>
      </header>

      <ProblemCard spec={spec} open={mode === "check"} />

      {mode === "check" && (
        <CheckAnswer
          spec={spec}
          trace={trace}
          placement="top"
          revealed={revealed}
          onSubmitted={(focus) => {
            setRevealed(true);
            if (focus !== null) go(focus);
          }}
          onSkip={() => setRevealed(true)}
          onJump={jump}
        />
      )}

      {revealed && (
        <>
          <section
            ref={simRef}
            aria-label="시뮬레이션"
            className="mt-6 scroll-mt-4 border-2 border-ink bg-surface/80 p-4 sm:p-6"
          >
            {trace.kind === "scheduling" ? <Gantt trace={trace} step={i} /> : <FrameTable trace={trace} step={i} />}
          </section>

          <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="단계 이동">
            <Btn onClick={() => go(0)} disabled={i === 0}>
              처음
            </Btn>
            <Btn onClick={() => go(i - 1)} disabled={i === 0}>
              이전 단계
            </Btn>
            <Btn
              primary
              className="min-w-24"
              disabled={predict}
              title={predict ? "먼저 예측하기를 켜면 재생 대신 한 단계씩 고릅니다" : undefined}
              onClick={() => {
                if (atEnd) {
                  go(0);
                  setPlaying(true);
                } else setPlaying((p) => !p);
              }}
            >
              {playing ? "멈춤" : atEnd ? "다시 재생" : "재생"}
            </Btn>
            <Btn onClick={next} disabled={atEnd}>
              다음 단계
            </Btn>
            <Btn onClick={() => go(total - 1)} disabled={atEnd}>
              끝
            </Btn>
            <label className="flex items-center gap-1.5 text-sm text-pencil">
              속도
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="border border-pencil/40 bg-surface px-2 py-2 text-ink"
              >
                {SPEEDS.map((s) => (
                  <option key={s.ms} value={s.ms}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              aria-pressed={predict}
              onClick={togglePredict}
              className={`border-2 border-ink px-3 py-2 text-sm font-medium ${predict ? "bg-marker" : "bg-surface hover:bg-marker/60"}`}
            >
              먼저 예측하기 {predict ? "켜짐" : "꺼짐"}
            </button>
            <span className="ml-auto text-sm text-pencil">
              {i + 1} / {total} 단계
            </span>
          </div>
          <p className="mt-2 text-xs text-pencil">키보드 ← → 로도 움직일 수 있습니다.</p>

          {predict && (
            <PredictCard question={question} feedback={feedback} score={score} onAnswer={answer} atEnd={atEnd} />
          )}

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_22rem]">
            <section aria-label="현재 상태">
              {trace.kind === "scheduling" ? <SchedState trace={trace} step={i} /> : <PagingSummary trace={trace} step={i} />}
            </section>

            <aside aria-live="polite" className="relative border-l-4 border-marker bg-surface p-4 shadow-[4px_4px_0_var(--grid)]">
              <h2 className="font-bold">{stepLabel}에 일어난 일</h2>
              <ul key={i} className="mt-3 animate-rise space-y-2 leading-relaxed">
                {lines.map((l, k) => (
                  <li key={k}>{l}</li>
                ))}
              </ul>
              <form className="mt-5 flex gap-2" onSubmit={(e) => e.preventDefault()}>
                <label htmlFor="ask" className="sr-only">
                  이 단계에 대해 질문하기
                </label>
                <input
                  id="ask"
                  placeholder="이 단계에서 궁금한 점 (AI 연결 예정)"
                  className="min-w-0 flex-1 border border-pencil/40 bg-paper px-3 py-2 text-sm"
                  disabled
                />
              </form>
              {spec.assumptions.length > 0 && (
                <p className="mt-4 text-sm text-pencil">적용한 가정: {spec.assumptions.join(", ")}</p>
              )}
            </aside>
          </div>

          {explanation && <ExplanationPanel label={stepLabel} explanation={explanation} />}

          {atEnd && (
            <>
              {trace.kind === "scheduling" && <SchedResult trace={trace} />}
              <Compare spec={spec} onOpen={(s) => router.push(simulateUrl(s, "view"))} />
            </>
          )}
        </>
      )}

      {mode === "view" && (
        <CheckAnswer
          spec={spec}
          trace={trace}
          placement="bottom"
          revealed={revealed}
          onSubmitted={() => {}}
          onSkip={() => {}}
          onJump={jump}
        />
      )}

      {revealed && (
        <section aria-label="다음에 할 일" className="mt-10 flex flex-wrap gap-2 border-t-2 border-ink pt-6">
          {!atEnd && <Btn onClick={() => go(total - 1)}>결과와 알고리즘 비교 보기</Btn>}
          <Btn onClick={newVariant}>수치만 바꾼 비슷한 문제 풀기</Btn>
          <Link href="/" className="border-2 border-ink bg-surface px-4 py-2 font-medium hover:bg-marker/60">
            새 문제 넣기
          </Link>
        </section>
      )}
    </main>
  );
}

function PredictCard({
  question,
  feedback,
  score,
  onAnswer,
  atEnd,
}: {
  question: Question | null;
  feedback: { ok: boolean; picked: string; answer: string } | null;
  score: { right: number; total: number };
  onAnswer: (key: string) => void;
  atEnd: boolean;
}) {
  return (
    <section aria-label="먼저 예측하기" className="mt-4 border-2 border-ink bg-marker/25 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">먼저 예측하기</h2>
        <span className="text-sm">
          맞힌 수 <b>{score.right}</b> / {score.total}
        </span>
      </div>
      <div aria-live="polite">
        {question ? (
          <>
            <p className="mt-2 font-medium">{question.prompt}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {question.choices.map((c) => (
                <Btn key={c.key} onClick={() => onAnswer(c.key)}>
                  {c.label}
                </Btn>
              ))}
            </div>
          </>
        ) : feedback ? (
          <p className={`mt-2 animate-rise font-medium ${feedback.ok ? "text-hit" : "text-fault"}`}>
            {feedback.ok ? `맞았습니다: ${feedback.answer}.` : `아닙니다. 고른 답은 ${feedback.picked}, 정답은 ${feedback.answer}입니다.`}{" "}
            <span className="text-ink">아래 해설에서 이유를 확인하고 다음 단계를 누르세요.</span>
          </p>
        ) : (
          <p className="mt-2 text-pencil">
            {atEnd
              ? "마지막 단계입니다."
              : "다음 단계를 누르면 결과를 먼저 고릅니다. 고를 것이 하나뿐인 단계는 바로 넘어갑니다."}
          </p>
        )}
      </div>
    </section>
  );
}

function ExplanationPanel({ label, explanation }: { label: string; explanation: Explanation }) {
  return (
    <section aria-labelledby="explain-title" className="mt-8 border-2 border-ink bg-surface p-4 sm:p-6">
      <h2 id="explain-title" className="text-xl font-bold">
        해설: {label}
      </h2>
      <div key={label} className="mt-6 grid animate-rise gap-6 md:grid-cols-2">
        {explanation.sections.map((s) => (
          <div key={s.title} className="min-w-0">
            <h3 className="font-bold">{s.title}</h3>
            <ul className="mt-2 space-y-1.5 leading-relaxed">
              {s.lines.map((l, k) => (
                <li key={k}>{l}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <details className="mt-6 border-t border-grid pt-4">
        <summary className="cursor-pointer font-medium">이 알고리즘의 규칙</summary>
        <p className="mt-2 max-w-3xl leading-relaxed text-pencil">{explanation.rule}</p>
      </details>
    </section>
  );
}

// ---------- 스케줄링 ----------

function useColors(trace: SchedulingTrace) {
  return Object.fromEntries(trace.processes.map((p, k) => [p.id, PROCESS_COLORS[k % PROCESS_COLORS.length]]));
}

function Gantt({ trace, step }: { trace: SchedulingTrace; step: number }) {
  const color = useColors(trace);
  const end = trace.gantt.at(-1)!.end;
  const last = step === trace.steps.length - 1;
  const now = trace.steps[step].time;
  const pct = (x: number) => `${(x / end) * 100}%`;
  // 지나간 시각의 눈금만 보여 준다 (앞으로의 구간 경계는 정답이므로)
  const ticks = [...new Set(trace.gantt.flatMap((g) => [g.start, g.end]))].filter((x) => last || x <= now);
  if (!ticks.includes(now)) ticks.push(now);

  return (
    <figure>
      <figcaption className="mb-3 flex items-baseline justify-between font-bold">
        간트 차트
        <span className="text-sm font-normal text-pencil">형광펜 = 지금 시각 {now}</span>
      </figcaption>
      <div className="relative h-16">
        {/* 형광펜: 현재 시각 */}
        <div
          className="absolute -top-2 -bottom-2 z-10 w-3 -translate-x-1/2 bg-marker/80 mix-blend-multiply transition-[left] duration-500"
          style={{ left: pct(now) }}
          aria-hidden
        />
        {trace.gantt.map((g, k) => {
          if (g.start >= now && !last) return null;
          const shownEnd = last ? g.end : Math.min(g.end, now);
          return (
            <div
              key={k}
              className="absolute inset-y-0 flex animate-reveal items-center justify-center overflow-hidden border-2 border-ink font-bold text-white transition-[width] duration-500"
              style={{
                left: pct(g.start),
                width: pct(shownEnd - g.start),
                background: g.id ? color[g.id] : "repeating-linear-gradient(45deg,#fff,#fff 4px,var(--grid) 4px,var(--grid) 8px)",
              }}
              title={`${g.id ?? "쉼"} ${g.start}–${g.end}`}
            >
              {g.id}
            </div>
          );
        })}
      </div>
      <div className="relative mt-1 h-6 text-sm text-pencil">
        {ticks.map((x) => (
          <span key={x} className={`absolute -translate-x-1/2 ${x === now && !last ? "font-bold text-ink" : ""}`} style={{ left: pct(x) }}>
            {x}
          </span>
        ))}
      </div>
    </figure>
  );
}

function SchedState({ trace, step }: { trace: SchedulingTrace; step: number }) {
  const color = useColors(trace);
  const s = trace.steps[step];
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <div>
        <h2 className="font-bold">CPU</h2>
        <div className="mt-3 flex min-h-11 items-center">
          {s.running ? (
            <span
              key={s.running}
              className="animate-pop border-2 border-ink px-4 py-1.5 font-bold text-white"
              style={{ background: color[s.running] }}
            >
              {s.running} 실행 중
            </span>
          ) : (
            <span className="text-pencil">{step === trace.steps.length - 1 ? "모두 끝남" : "쉬는 중"}</span>
          )}
        </div>
        <h2 className="mt-5 font-bold">준비 큐</h2>
        <p className="mt-1 text-sm text-pencil">왼쪽이 큐의 앞</p>
        <ol className="mt-3 flex min-h-11 flex-wrap gap-2">
          {s.readyQueue.length === 0 && <li className="text-pencil">비어 있음</li>}
          {s.readyQueue.map((id) => (
            <li key={id} className="animate-pop border-2 border-ink bg-surface px-3 py-1.5 font-bold" style={{ color: color[id] }}>
              {id}
            </li>
          ))}
        </ol>
      </div>
      <div>
        <h2 className="font-bold">남은 실행 시간</h2>
        <ul className="mt-3 space-y-2">
          {trace.processes.map((p) => {
            const r = s.remaining[p.id];
            return (
              <li key={p.id} className="grid grid-cols-[2.5rem_1fr_2rem] items-center gap-2">
                <span className="font-bold">{p.id}</span>
                <span className="h-3 border border-ink bg-surface">
                  <span
                    className="block h-full transition-[width] duration-500"
                    style={{ width: `${(r / p.burst) * 100}%`, background: color[p.id] }}
                  />
                </span>
                <span className="text-right">{r}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function SchedResult({ trace }: { trace: SchedulingTrace }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold">결과</h2>
      <p className="mt-2">
        평균 대기 시간 <b>{fmtNum(trace.avgWaiting)}</b>, 평균 반환 시간 <b>{fmtNum(trace.avgTurnaround)}</b>, 평균 응답 시간{" "}
        <b>{fmtNum(trace.avgResponse)}</b>
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[32rem] border-2 border-ink bg-surface text-left">
          <thead className="border-b-2 border-ink">
            <tr>
              {["프로세스", "도착", "실행", "완료", "반환", "대기", "응답"].map((h) => (
                <th key={h} className="px-3 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {trace.processes.map((p) => (
              <tr key={p.id} className="border-t border-grid">
                <td className="px-3 py-2 font-bold">{p.id}</td>
                {[p.arrival, p.burst, p.completion, p.turnaround, p.waiting, p.response].map((v, k) => (
                  <td key={k} className="px-3 py-2">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-pencil">반환 = 완료 − 도착, 대기 = 반환 − 실행, 응답 = 처음 실행 − 도착</p>
    </section>
  );
}

// ---------- 페이지 교체 ----------

function FrameTable({ trace, step }: { trace: PagingTrace; step: number }) {
  const rows = trace.steps[0].frames.length;
  return (
    <figure className="overflow-x-auto">
      <figcaption className="mb-3 font-bold">프레임 표</figcaption>
      <table className="w-max border-collapse text-center">
        <thead>
          <tr>
            <th className="whitespace-nowrap px-2 py-1 text-left text-sm font-medium text-pencil">참조</th>
            {trace.steps.map((s) => (
              <th key={s.index} className={`w-9 px-1 py-1 transition-colors duration-300 ${s.index === step ? "bg-marker" : ""}`}>
                {s.page}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              <th className="whitespace-nowrap px-2 py-1 text-left text-sm font-medium text-pencil">프레임 {r + 1}</th>
              {trace.steps.map((s) => {
                const shown = s.index <= step;
                const changed = shown && !s.hit && s.slot === r;
                const current = s.index === step;
                return (
                  <td
                    key={s.index}
                    className={`h-9 min-w-9 border border-ink transition-colors duration-300 ${current ? "bg-marker/50" : "bg-surface"} ${
                      changed ? "font-bold text-fault" : ""
                    } ${changed && current ? "animate-flash" : ""}`}
                  >
                    {shown ? (s.frames[r] ?? "") : ""}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr>
            <th className="whitespace-nowrap px-2 py-1 text-left text-sm font-medium text-pencil">결과</th>
            {trace.steps.map((s) => (
              <td key={s.index} className={`whitespace-nowrap px-0.5 py-1 text-sm font-bold ${s.hit ? "text-hit" : "text-fault"}`}>
                {s.index <= step ? (
                  <span className={`inline-block ${s.index === step ? "animate-pop" : ""}`}>{s.hit ? "적중" : "부재"}</span>
                ) : (
                  ""
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </figure>
  );
}

function PagingSummary({ trace, step }: { trace: PagingTrace; step: number }) {
  const upto = trace.steps.slice(0, step + 1);
  const faults = upto.filter((s) => !s.hit).length;
  return (
    <div>
      <h2 className="font-bold">지금까지</h2>
      <p className="mt-2 text-lg">
        페이지 부재 <b className="text-fault">{faults}</b>회, 적중 <b className="text-hit">{upto.length - faults}</b>회
      </p>
      {step === trace.steps.length - 1 && (
        <p className="mt-2 text-pencil">
          전체 {trace.steps.length}번 참조 중 부재 {trace.faults}회 (부재율 {Math.round((trace.faults / trace.steps.length) * 100)}%)
        </p>
      )}
    </div>
  );
}
