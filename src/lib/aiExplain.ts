import { generateText, type LanguageModel } from "ai";
import { z } from "zod";
import { simulate, type PagingSpec, type PagingTrace, type SchedulingSpec, type SchedulingTrace, type UserSegment } from "../engine";
import { checkPaging, checkScheduling, parseUserGantt, type CheckResult, type PagingInputColumn } from "./checkAnswer";
import { explainPagingStep, explainSchedStep, pagingRule, schedulingRule, type Explanation } from "./explain";
import { billedTokens, type CallOptions } from "./parseProblem";
import { EXAMPLES } from "./aiExamples";
import { buildSystem, OFF_TOPIC_REPLY, REQUEST } from "./aiPrompts";
import { ProblemSpecSchema, type ProblemSpec } from "./schema";
import { similarPaging, similarScheduling } from "./similar";

// AI 설명: 단계별 질문 답변과 오답 원인 설명.
// AI에게는 엔진이 계산한 사실(문제 조건, 단계 기록, 엔진 해설, 진단 결과)만 준다. 브라우저가 보낸 결과는 믿지 않고,
// 서버에서 문제 조건을 검증한 뒤 엔진을 다시 돌려 사실을 만든다. 화면의 정답 수치는 계속 엔진 값만 쓴다.

// maxOutputTokens에는 생각 토큰도 들어간다. 설명은 생각 수준 medium이라 넉넉히 둔다 (12. 7.)
export const EXPLAIN_LIMITS = {
  questionChars: 300,
  bodyChars: 32_000,
  maxOutputTokens: 2_500,
  problemMaxOutputTokens: 1_200,
  answerChars: 1_500,
  historyTurns: 3,
};

// ---------- 요청 형식 ----------

const SchedAnswerSchema = z.object({
  kind: z.literal("scheduling"),
  gantt: z.string().max(1_000).default(""),
  avgWaiting: z.string().max(30).default(""),
  avgTurnaround: z.string().max(30).default(""),
});
const PagingAnswerSchema = z.object({
  kind: z.literal("paging"),
  columns: z
    .array(
      z.object({
        frames: z.array(z.number().int().min(0).max(10_000).nullable()).max(10).nullable(),
        hit: z.boolean().nullable(),
      }),
    )
    .max(100),
  faults: z.string().max(10).default(""),
});
const AnswerSchema = z.discriminatedUnion("kind", [SchedAnswerSchema, PagingAnswerSchema]);

export const ExplainRequestSchema = z.discriminatedUnion("type", [
  // 지금 보는 단계에 대한 질문
  z.object({
    type: z.literal("step"),
    spec: ProblemSpecSchema,
    step: z.number().int().min(0),
    question: z.string().trim().min(1).max(EXPLAIN_LIMITS.questionChars),
    // 같은 단계에서 앞서 주고받은 질문과 답 (이어서 묻기). 화면에 보인 글이라 데이터로만 다룬다
    history: z
      .array(z.object({ q: z.string().max(EXPLAIN_LIMITS.questionChars), a: z.string().max(EXPLAIN_LIMITS.answerChars) }))
      .max(EXPLAIN_LIMITS.historyTurns)
      .default([]),
  }),
  // 지금 보는 단계를 질문 없이 설명 ("AI 설명 듣기")
  z.object({ type: z.literal("walkthrough"), spec: ProblemSpecSchema, step: z.number().int().min(0) }),
  // 내 풀이가 틀린 이유
  z.object({ type: z.literal("mistake"), spec: ProblemSpecSchema, answer: AnswerSchema }),
  // 수치만 바꾼 변형 문제의 문제 글. 수치는 코드가 정하고 AI는 글만 쓴다
  z.object({ type: z.literal("problem"), spec: ProblemSpecSchema }),
]);
export type ExplainRequest = z.input<typeof ExplainRequestSchema>;
export type MistakeAnswer = z.input<typeof AnswerSchema>;
export type ExplainJob = {
  type: "step" | "walkthrough" | "mistake" | "problem";
  facts: string;
  kind?: "scheduling" | "paging"; // 지식과 예시를 문제 종류에 맞춰 고른다
  question?: string;
  history?: { q: string; a: string }[];
  spec?: ProblemSpec; // problem: AI가 쓴 글에 조건이 빠짐없이 들어갔는지 확인할 때 씀
};

type Prepared = { ok: true; job: ExplainJob } | { ok: false; status: number; message: string };
const reject = (message: string): Prepared => ({ ok: false, status: 400, message });

// 요청을 검증하고 엔진으로 사실을 만든다. AI를 부르기 전에 끝나는 일이라 사용량을 쓰지 않는다.
export function prepareExplain(body: unknown): Prepared {
  const parsed = ExplainRequestSchema.safeParse(body);
  if (!parsed.success) {
    const question = parsed.error.issues.some((i) => i.path[0] === "question");
    return reject(question ? `질문은 1~${EXPLAIN_LIMITS.questionChars}자로 적어 주세요.` : "요청 형식이 올바르지 않습니다.");
  }
  const req = parsed.data;
  const spec = req.spec;

  if (req.type === "step" || req.type === "walkthrough") {
    const facts = stepFacts(spec, req.step);
    if (facts === null) return reject("없는 단계입니다.");
    return {
      ok: true,
      job:
        req.type === "step"
          ? { type: "step", kind: spec.kind, facts, question: req.question, history: req.history }
          : { type: "walkthrough", kind: spec.kind, facts },
    };
  }
  if (req.type === "problem") return { ok: true, job: { type: "problem", kind: spec.kind, facts: problemFacts(spec), spec } };

  const a = req.answer;
  if (spec.kind === "scheduling" && a.kind === "scheduling") {
    const trace = simulate(spec);
    const g = parseUserGantt(a.gantt, spec.processes.map((p) => p.id));
    if (g.unknown.length) return reject("간트 차트에 문제에 없는 이름이 있습니다.");
    const input = { segments: g.segments, avgWaiting: a.avgWaiting, avgTurnaround: a.avgTurnaround };
    const check = checkScheduling(spec, trace, input);
    if (!hasMistake(check)) return reject("틀린 곳이 없어서 AI 설명이 필요 없습니다.");
    const facts = mistakeFacts({
      problem: problemLines(spec),
      user: g.segments.length ? g.segments.map(segText).join(", ") : null,
      correct: schedAnswerText(trace),
      check,
      focus: check.mismatch ? explainSchedStep(spec, trace, check.mismatch.focusStep) : null,
      similar: similarScheduling(spec, input),
    });
    return { ok: true, job: { type: "mistake", facts } };
  }
  if (spec.kind === "paging" && a.kind === "paging") {
    if (a.columns.length > spec.references.length || a.columns.some((c) => c.frames && c.frames.length !== spec.frames))
      return reject("프레임 표의 크기가 문제와 다릅니다.");
    const trace = simulate(spec);
    const check = checkPaging(spec, trace, a.columns, a.faults);
    if (!hasMistake(check)) return reject("틀린 곳이 없어서 AI 설명이 필요 없습니다.");
    const facts = mistakeFacts({
      problem: problemLines(spec),
      user: pagingUserText(spec, a.columns),
      correct: pagingAnswerText(trace),
      check,
      focus: check.mismatch ? explainPagingStep(spec, trace, check.mismatch.focusStep) : null,
      similar: similarPaging(spec, a.columns, a.faults),
    });
    return { ok: true, job: { type: "mistake", facts } };
  }
  return reject("문제 종류와 풀이 종류가 다릅니다.");
}

const hasMistake = (c: CheckResult) => c.mismatch !== null || c.numbers.some((n) => !n.ok);

// ---------- 엔진 값으로 만드는 사실 ----------

// 6.5는 6.5로, 17/3은 5.67로 (소수 둘째 자리까지, 끝의 0은 뺌)
const num = (v: number) => String(Number(v.toFixed(2)));
const sectionsText = (e: Explanation) =>
  e.sections.map((s) => `[${s.title}]\n${s.lines.map((l) => `- ${l}`).join("\n")}`).join("\n");

function problemLines(spec: ProblemSpec): string[] {
  if (spec.kind === "scheduling")
    return [
      `문제: CPU 스케줄링, 알고리즘 ${spec.algorithm}${spec.algorithm === "RR" ? `, 타임 퀀텀 ${spec.quantum}` : ""}`,
      `프로세스: ${spec.processes
        .map((p) => `${p.id}(도착 ${p.arrival}, 실행 ${p.burst}${p.priority !== undefined ? `, 우선순위 ${p.priority}` : ""})`)
        .join(", ")}`,
      `규칙: ${schedulingRule(spec)}`,
      ...(spec.assumptions.length ? [`적용한 가정: ${spec.assumptions.join(", ")}`] : []),
    ];
  return [
    `문제: 페이지 교체, 알고리즘 ${spec.algorithm}, 프레임 ${spec.frames}개`,
    `참조열: ${spec.references.join(" ")}`,
    `규칙: ${pagingRule(spec)}`,
  ];
}

// 지금 보는 단계의 사실. 화면에 이미 보이는 것(지나간 간트 차트, 이 단계 해설)까지만 준다.
export function stepFacts(spec: ProblemSpec, i: number): string | null {
  if (spec.kind === "scheduling") {
    const trace = simulate(spec);
    return i < trace.steps.length ? schedStepFacts(spec, trace, i) : null;
  }
  const trace = simulate(spec);
  return i < trace.steps.length ? pagingStepFacts(spec, trace, i) : null;
}

function schedStepFacts(spec: SchedulingSpec, trace: SchedulingTrace, i: number): string {
  const s = trace.steps[i];
  const last = i === trace.steps.length - 1;
  const done = trace.gantt
    .filter((g) => last || g.start < s.time)
    .map((g) => `${g.id ?? "쉼"} ${g.start}–${last ? g.end : Math.min(g.end, s.time)}`);
  const lines = [
    ...problemLines(spec),
    "",
    `지금 보는 단계: 시각 ${s.time} (${i + 1}/${trace.steps.length}단계)`,
    `CPU: ${s.running ? `${s.running} 실행` : last ? "모두 끝남" : "쉼"}`,
    `준비 큐(앞→뒤): ${s.readyQueue.join(", ") || "비어 있음"}`,
    `남은 실행 시간: ${trace.processes.map((p) => `${p.id} ${s.remaining[p.id]}`).join(", ")}`,
    `지금까지 간트 차트: ${done.join(", ") || "아직 없음"}`,
    "",
    "엔진 해설:",
    sectionsText(explainSchedStep(spec, trace, i)),
  ];
  if (last)
    lines.push(
      "",
      "결과:",
      ...trace.processes.map((p) => `${p.id}: 완료 ${p.completion}, 반환 ${p.turnaround}, 대기 ${p.waiting}, 응답 ${p.response}`),
      `평균 대기 ${num(trace.avgWaiting)}, 평균 반환 ${num(trace.avgTurnaround)}, 평균 응답 ${num(trace.avgResponse)}`,
    );
  return lines.join("\n");
}

function pagingStepFacts(spec: PagingSpec, trace: PagingTrace, i: number): string {
  const s = trace.steps[i];
  const upto = trace.steps.slice(0, i + 1);
  const faults = upto.filter((x) => !x.hit).length;
  const lines = [
    ...problemLines(spec),
    "",
    `지금 보는 단계: ${i + 1}번째 참조, 페이지 ${s.page} (${i + 1}/${trace.steps.length}단계)`,
    `결과: ${s.hit ? "적중" : "부재"}${s.victim !== null ? `, 내보낸 페이지 ${s.victim}` : ""}`,
    `처리 후 프레임: ${s.frames.map((f, k) => `${k + 1}번 ${f ?? "빈칸"}`).join(", ")}`,
    `지금까지 부재 ${faults}회, 적중 ${upto.length - faults}회`,
    "",
    "엔진 해설:",
    sectionsText(explainPagingStep(spec, trace, i)),
  ];
  if (i === trace.steps.length - 1) lines.push("", `전체: 부재 ${trace.faults}회, 적중 ${trace.hits}회`);
  return lines.join("\n");
}

const segText = (s: UserSegment) =>
  `${s.id ?? "쉼"}${s.end !== undefined ? ` ${s.start ?? "?"}–${s.end}` : ""}`;

const schedAnswerText = (trace: SchedulingTrace) =>
  `${trace.gantt.map((g) => `${g.id ?? "쉼"} ${g.start}–${g.end}`).join(", ")} (평균 대기 ${num(trace.avgWaiting)}, 평균 반환 ${num(trace.avgTurnaround)})`;

const pagingAnswerText = (trace: PagingTrace) =>
  `${trace.steps
    .map((s) => `${s.page}:${s.hit ? "적중" : s.victim !== null ? `부재(${s.victim} 내보냄)` : "부재"}`)
    .join(" ")} (부재 ${trace.faults}회)`;

function pagingUserText(spec: PagingSpec, cols: PagingInputColumn[]) {
  const parts = cols
    .map((c, k) => {
      const mark = c.hit === null ? "" : c.hit ? "적중" : "부재";
      const frames = c.frames?.some((f) => f !== null) ? `[${c.frames.map((f) => f ?? "빈칸").join(" ")}]` : "";
      return mark || frames ? `${spec.references[k]}:${mark}${frames}` : null;
    })
    .filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

function mistakeFacts(f: {
  problem: string[];
  user: string | null;
  correct: string;
  check: CheckResult;
  focus: Explanation | null;
  similar: string[];
}): string {
  const lines = [...f.problem, ""];
  if (f.user) lines.push(`학생이 적은 풀이: ${f.user}`);
  lines.push(`정답 전체: ${f.correct}`);
  const m = f.check.mismatch;
  if (m)
    lines.push("", `처음 달라진 곳: ${m.title}`, `정답: ${m.expected}`, `학생 풀이: ${m.actual}`, "엔진이 찾은 원인:", ...m.lines.map((l) => `- ${l}`));
  for (const n of f.check.numbers) lines.push(`${n.label}: 학생 답 ${n.user}, 정답 ${num(n.expected)} (${n.ok ? "맞음" : "틀림"})`);
  if (f.check.note) lines.push(`비교 범위: ${f.check.note}`);
  if (f.similar.length) lines.push("", `엔진 확인: 학생 풀이는 다음 조건으로 푼 정답과 처음부터 끝까지 같습니다: ${f.similar.join(", ")}`);
  if (f.focus) lines.push("", "처음 달라진 단계의 엔진 해설:", sectionsText(f.focus));
  return lines.join("\n");
}

// ---------- 변형 문제 글 ----------

const ALG_FULL: Record<string, string> = {
  FCFS: "FCFS(선입선처리)",
  SJF: "SJF(비선점 최단 작업 우선)",
  SRTF: "SRTF(선점형 SJF, 최소 잔여 시간 우선)",
  HRN: "HRN(최고 응답 비율 우선)",
  RR: "RR(라운드 로빈)",
  PRIORITY: "우선순위",
  FIFO: "FIFO",
  LRU: "LRU",
  OPT: "OPT(최적)",
};

// 문제 글을 쓸 때 줄 조건. 정답은 계산하지 않으므로 AI가 답을 흘릴 수 없다.
function problemFacts(spec: ProblemSpec): string {
  if (spec.kind === "scheduling") {
    const priority = spec.algorithm === "PRIORITY";
    return [
      "종류: CPU 스케줄링",
      `알고리즘: ${ALG_FULL[spec.algorithm]}`,
      `프로세스 (이름, 도착 시간, 실행 시간${priority ? ", 우선순위" : ""}):`,
      ...spec.processes.map((p) => `${p.id}: 도착 ${p.arrival}, 실행 ${p.burst}${priority ? `, 우선순위 ${p.priority}` : ""}`),
      ...(spec.algorithm === "RR" ? [`타임 퀀텀: ${spec.quantum}`] : []),
      ...(priority
        ? [`우선순위 규칙: 숫자가 ${spec.rules.lowerIsHigher ? "작을수록" : "클수록"} 높음, ${spec.rules.preemptive ? "선점형" : "비선점형"}`]
        : []),
      "구할 것: 간트 차트, 평균 대기 시간, 평균 반환 시간",
    ].join("\n");
  }
  return [
    "종류: 페이지 교체",
    `알고리즘: ${ALG_FULL[spec.algorithm]}`,
    `프레임 수: ${spec.frames} (처음에는 모두 비어 있음)`,
    `참조열: ${spec.references.join(" ")}`,
    "구할 것: 참조마다 프레임 상태, 페이지 부재 횟수",
  ].join("\n");
}

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const numbersIn = (t: string) => (t.match(/\d+/g) ?? []).map(Number);
// want가 xs 안에 순서대로 들어 있나 (사이에 다른 수가 있어도 됨)
const inOrder = (xs: number[], want: number[]) => {
  let k = 0;
  for (const x of xs) if (k < want.length && x === want[k]) k++;
  return k === want.length;
};
// run이 xs 안에 끊기지 않고 그대로 들어 있나
const containsRun = (xs: number[], run: number[]) => xs.some((_, i) => run.every((r, k) => xs[i + k] === r));

// AI가 쓴 문제 글에서 빠지거나 바뀐 조건을 찾는다. 비어 있으면 통과.
// 스케줄링은 프로세스 이름이 있는 줄에 그 프로세스의 도착·실행(·우선순위) 값이 순서대로 있어야 한다.
export function missingInProblemText(spec: ProblemSpec, text: string): string[] {
  const missing: string[] = [];
  if (spec.kind === "scheduling") {
    const idRe = (id: string, flags = "") => new RegExp(`(^|[^A-Za-z0-9])${escapeRe(id)}(?![A-Za-z0-9])`, flags);
    // "P1"의 1처럼 이름에 붙은 숫자는 값으로 세지 않는다
    const stripIds = (line: string) => spec.processes.reduce((l, p) => l.replace(idRe(p.id, "g"), "$1 "), line);
    const lines = text.split("\n");
    for (const p of spec.processes) {
      const want = [p.arrival, p.burst, ...(spec.algorithm === "PRIORITY" && p.priority !== undefined ? [p.priority] : [])];
      if (!lines.some((l) => idRe(p.id).test(l) && inOrder(numbersIn(stripIds(l)), want)))
        missing.push(`${p.id}(${want.join(", ")})`);
    }
    // 퀀텀은 "퀀텀"이라는 말이 있는 줄에 있어야 한다 (다른 값과 같은 수일 수 있어서)
    if (spec.algorithm === "RR" && !lines.some((l) => /퀀텀|quantum|타임\s*슬라이스|시간\s*할당/i.test(l) && numbersIn(stripIds(l)).includes(spec.quantum!)))
      missing.push(`타임 퀀텀 ${spec.quantum}`);
  } else {
    // 프레임 수는 "프레임"이라는 말이 있는 줄에 있어야 한다 (참조열에도 같은 수가 나올 수 있어서)
    if (!text.split("\n").some((l) => /프레임|frame/i.test(l) && numbersIn(l.replace(spec.references.join(" "), "")).includes(spec.frames)))
      missing.push(`프레임 ${spec.frames}개`);
    if (!containsRun(numbersIn(text), spec.references)) missing.push(`참조열 ${spec.references.join(" ")}`);
  }
  return missing;
}

// ---------- AI 호출 ----------

// 지시문은 aiPrompts.ts, 좋은 답 예시는 aiExamples.ts에 있다.
// SECURITY: LLM01 (Prompt Injection), LLM09 (Misinformation) — 학생 질문·이전 대화는 태그 안의 데이터로만 다루고, 근거는 엔진 사실로 한정. 답의 숫자가 사실에 없으면 다시 쓰게 하고, 그래도 없으면 보여 주지 않음
// OWASP: Top 10 for LLM Applications 2025 (v2025.1, published November 2025)
// Confidence: MODERATE — 지시문만으로는 주입을 막을 수 없음. 출력은 화면에 글자로만 보이고 도구 호출이 없어 피해 범위가 작음
// Level: Moderate
// Declined: High (주입 분류기) — 정답 수치는 화면에서 엔진 값으로 따로 보여 줌
// Pattern: grounded_context_only + data_tagging + output_length_cap + numeric_grounding_check
// Requires layering: 사용량 한도(aiGuard), 화면의 "수치는 엔진 값으로 확인" 안내
// Applied by: llm-secure-patterns v1.0.0 / LLM Endpoint Hardening
// Date applied: 2026-12-07

// 태그를 닫아 데이터 밖으로 나오는 것을 막는다
const untag = (t: string) => t.replace(/<\/?\s*(사실|질문|이전_대화|답|example|examples)\s*>/gi, "");

// 마크다운 기호를 걷어 내고 길이를 제한한다 (화면에는 글자로만 보임)
const clean = (t: string) =>
  t
    .replace(/\*\*|__|`/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .trim()
    .slice(0, EXPLAIN_LIMITS.answerChars);

// 글에 나온 숫자 (P1, A2 같은 이름에 붙은 숫자와 "3~5문장" 같은 분량 표시는 빼고, 1.50과 1.5는 같은 값으로 본다)
const numbersOf = (t: string) =>
  (t.replace(/[A-Za-z]+\d+/g, " ").match(/\d+(?:\.\d+)?/g) ?? []).map((x) => String(Number(x)));

// 사실(과 질문, 이전 대화)에 없는 숫자. 비어 있으면 통과
export function ungroundedNumbers(answer: string, ...sources: string[]): string[] {
  const known = new Set(sources.flatMap(numbersOf));
  return [...new Set(numbersOf(answer).filter((n) => !known.has(n)))];
}

export type ExplainResult = { ok: true; text: string; tokens: number } | { ok: false; message: string; tokens: number };

// AI에게 보내는 사용자 메시지. 평가 스크립트도 같은 모양을 쓴다
export function buildUserContent(job: ExplainJob, feedback = ""): string {
  const facts = `<사실>\n${job.facts}\n</사실>`;
  if (job.type !== "step") return `${facts}\n\n${REQUEST[job.type]}${feedback}`;
  const history = (job.history ?? [])
    .slice(-EXPLAIN_LIMITS.historyTurns)
    .map((h) => `학생: ${untag(h.q)}\n조교: ${untag(h.a)}`)
    .join("\n");
  return `${facts}\n\n${history ? `<이전_대화>\n${history}\n</이전_대화>\n\n` : ""}<질문>\n${untag(job.question ?? "")}\n</질문>${feedback}`;
}

// 예시 사실은 실제 엔진으로 만든다. 사실의 모양이 바뀌어도 예시가 같이 따라간다
const examplesCache = new Map<string, string>();
export function renderExamples(type: ExplainJob["type"], kind?: ExplainJob["kind"]): string {
  const key = `${type}:${kind ?? "all"}`;
  const cached = examplesCache.get(key);
  if (cached !== undefined) return cached;
  const items = EXAMPLES.filter((e) => e.task === type && (!kind || e.request.spec.kind === kind)).map((e) => {
    const r = prepareExplain(e.request);
    if (!r.ok) throw new Error(`예시 요청이 잘못됨: ${e.id} (${r.message})`);
    const q = e.request.type === "step" ? `\n<질문>\n${e.request.question}\n</질문>` : `\n${REQUEST[type as Exclude<ExplainJob["type"], "step">]}`;
    return `<example>\n<사실>\n${r.job.facts}\n</사실>${q}\n<답>\n${e.answer}\n</답>\n</example>`;
  });
  const text = items.length ? `<examples>\n아래는 좋은 답의 예시다. 같은 모양, 깊이, 말투로 쓰되 문장을 베끼지 말고, 숫자와 프로세스 이름은 지금 받은 <사실>에서만 가져온다.\n${items.join("\n")}\n</examples>` : "";
  examplesCache.set(key, text);
  return text;
}

export const systemFor = (type: ExplainJob["type"], kind?: ExplainJob["kind"]) => buildSystem(type, renderExamples(type, kind), kind);

export async function runExplain(model: LanguageModel, job: ExplainJob, { signal, providerOptions }: CallOptions = {}): Promise<ExplainResult> {
  let tokens = 0;
  let feedback = "";
  // 문제 글은 조건이 빠졌을 때, 설명은 사실에 없는 숫자가 나왔을 때 한 번 다시 쓰게 한다
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await generateText({
      model,
      system: systemFor(job.type, job.kind),
      messages: [{ role: "user", content: buildUserContent(job, feedback) }],
      maxOutputTokens: job.type === "problem" ? EXPLAIN_LIMITS.problemMaxOutputTokens : EXPLAIN_LIMITS.maxOutputTokens,
      maxRetries: 1,
      abortSignal: signal,
      providerOptions,
    });
    tokens += billedTokens(res.usage);
    const text = clean(res.text);
    if (!text) return { ok: false, tokens, message: "AI가 답을 만들지 못했습니다. 잠시 뒤 다시 시도하세요." };

    if (job.type === "problem" && job.spec) {
      const missing = missingInProblemText(job.spec, text);
      if (missing.length) {
        feedback = `\n\n앞선 글에 빠졌거나 바뀐 조건이 있습니다: ${missing.join(", ")}. 모든 조건을 그대로 넣어 다시 써 주세요.`;
        continue;
      }
    } else if (text !== OFF_TOPIC_REPLY) {
      const extra = ungroundedNumbers(text, job.facts, job.question ?? "", ...(job.history ?? []).flatMap((h) => [h.q, h.a]));
      if (extra.length) {
        feedback = `\n\n앞선 답에 사실에 없는 숫자(${extra.join(", ")})가 있었습니다. <사실>에 적힌 값만 써서 다시 답해 주세요.`;
        continue;
      }
    }
    return { ok: true, tokens, text: res.finishReason === "length" ? `${text}…` : text };
  }
  return job.type === "problem"
    ? { ok: false, tokens, message: "AI가 조건에 맞는 문제 글을 쓰지 못했습니다. 아래 표의 조건으로 풀면 됩니다." }
    : { ok: false, tokens, message: "AI 답에서 확인되지 않은 숫자가 나와 보여 주지 않습니다. 화면의 해설(엔진 값)을 참고하세요." };
}
