import {
  diagnosePaging,
  diagnoseScheduling,
  type PagingMismatch,
  type PagingSpec,
  type PagingTrace,
  type SchedMismatch,
  type SchedulingSpec,
  type SchedulingTrace,
  type UserSegment,
} from "../engine";
import { eulReul, iGa, josa } from "./describe";
import { better, explainPagingStep, explainSchedStep, metricText } from "./explain";

// 내 풀이 진단: 학생이 넣은 풀이를 해석하고, 엔진 결과와 처음 어긋난 곳의 원인을 엔진 값만으로 설명한다.
// AI 설명은 나중에 이 결과(처음 틀린 단계, 정답, 내 풀이)를 받아 덧붙인다.

const eunNeun = (w: string) => josa(w, "은", "는");
const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2));

// ---------- 입력 해석 ----------

const IDLE_WORDS = new Set(["쉼", "idle", "유휴", "휴식", "-", "—"]);

export type ParsedGantt = { segments: UserSegment[]; unknown: string[] };

// 간트 차트 글을 구간 배열로 바꾼다.
// 받는 형식: "P1 P2 P4 P1 P3"(순서만), "P1 0-1 P2 1-5"·"P1(0-1)"(구간), "0 P1 1 P2 5"(경계 시각)
// 프로세스 뒤에 오는 숫자 중 마지막 값을 그 구간의 끝 시각으로 본다. 같은 프로세스가 이어지면 한 구간으로 합친다.
export function parseUserGantt(text: string, ids: string[]): ParsedGantt {
  const byLower = new Map(ids.map((id) => [id.toLowerCase(), id]));
  const segments: UserSegment[] = [];
  const unknown: string[] = [];
  const chunks = text.split(/[\s,|→>]+/).filter(Boolean);
  for (const chunk of chunks) {
    const tokens = IDLE_WORDS.has(chunk) ? [chunk] : chunk.split(/[()[\]:~\-–]+/).filter(Boolean);
    for (const tok of tokens) {
      if (/^\d+$/.test(tok)) {
        const last = segments.at(-1);
        if (last) last.end = Number(tok);
      } else if (IDLE_WORDS.has(tok.toLowerCase())) {
        segments.push({ id: null });
      } else if (byLower.has(tok.toLowerCase())) {
        segments.push({ id: byLower.get(tok.toLowerCase())! });
      } else {
        unknown.push(tok);
      }
    }
  }
  const merged = segments.reduce<UserSegment[]>((acc, s) => {
    const last = acc.at(-1);
    if (last && last.id === s.id) last.end = s.end ?? last.end;
    else acc.push({ ...s });
    return acc;
  }, []);
  // 시작 시각은 앞 구간의 끝 (첫 구간은 0)
  merged.forEach((s, k) => {
    const prevEnd = k === 0 ? 0 : merged[k - 1].end;
    if (prevEnd !== undefined) s.start = prevEnd;
  });
  return { segments: merged, unknown };
}

// "5.67", "17/3", "6" 같은 답을 읽는다. decimals는 소수점 아래 자릿수 (분수는 null)
export function parseAnswerNumber(text: string): { value: number; decimals: number | null } | null {
  const t = text.trim();
  const frac = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (frac) {
    const d = Number(frac[2]);
    return d === 0 ? null : { value: Number(frac[1]) / d, decimals: null };
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return { value: Number(t), decimals: t.includes(".") ? t.split(".")[1].length : 0 };
}

// 학생이 반올림해 적은 답도 맞다고 본다. 정수로 적었으면 정확히 같아야 한다.
export function answerMatches(text: string, expected: number): boolean {
  const a = parseAnswerNumber(text);
  if (!a) return false;
  if (Math.abs(a.value - expected) < 1e-9) return true;
  if (a.decimals === null || a.decimals === 0) return false;
  const f = 10 ** a.decimals;
  return Math.abs(Math.round(expected * f) / f - a.value) < 1e-9;
}

// ---------- 결과 ----------

export type NumberCheck = { label: string; user: string; expected: number; ok: boolean };

export type MismatchExplanation = {
  title: string;
  expected: string; // 정답
  actual: string; // 내 풀이
  lines: string[]; // 원인 설명
  focusStep: number; // 애니메이션에서 보여 줄 단계
};

export type CheckResult = {
  compared: number; // 비교한 구간 수 또는 참조 수
  total: number; // 정답의 전체 구간 수 또는 참조 수
  note?: string; // 비교 범위 안내
  mismatch: MismatchExplanation | null;
  numbers: NumberCheck[];
};

// ---------- CPU 스케줄링 ----------

const segLabel = (s: { id: string | null; start?: number; end?: number }) => {
  const has = (v?: number) => v !== undefined && !Number.isNaN(v);
  const name = s.id ?? "쉼";
  if (has(s.start) && has(s.end)) return `${name} ${s.start}–${s.end}`;
  if (has(s.end)) return `${name} (시각 ${s.end}까지)`;
  return name;
};

export function checkScheduling(
  spec: SchedulingSpec,
  trace: SchedulingTrace,
  input: { segments: UserSegment[]; avgWaiting?: string; avgTurnaround?: string },
): CheckResult {
  const numbers: NumberCheck[] = [];
  if (input.avgWaiting?.trim())
    numbers.push({ label: "평균 대기 시간", user: input.avgWaiting.trim(), expected: trace.avgWaiting, ok: answerMatches(input.avgWaiting, trace.avgWaiting) });
  if (input.avgTurnaround?.trim())
    numbers.push({ label: "평균 반환 시간", user: input.avgTurnaround.trim(), expected: trace.avgTurnaround, ok: answerMatches(input.avgTurnaround, trace.avgTurnaround) });

  const user = input.segments;
  if (!user.length) return { compared: 0, total: trace.gantt.length, mismatch: null, numbers };

  // 학생이 CPU 쉼을 적지 않았으면 정답에서도 쉼 구간을 빼고 비교한다
  const withIdle = user.some((s) => s.id === null);
  const gantt = withIdle ? trace.gantt : trace.gantt.filter((g) => g.id !== null);
  const compareTrace = { ...trace, gantt };
  // 끝 시각만 비교한다. 시작 시각은 앞 구간의 끝이라 따로 볼 필요가 없고, 쉼을 뺀 풀이에서는 틀린 값이 된다
  const m = diagnoseScheduling(compareTrace, user.map(({ id, end }) => ({ id, end })));
  const timed = user.some((s) => s.end !== undefined);
  const note = [
    timed ? null : "시각을 넣지 않아 실행 순서만 비교했습니다.",
    withIdle || gantt.length === trace.gantt.length ? null : "CPU가 쉬는 구간은 빼고 비교했습니다.",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    compared: m ? m.index : gantt.length,
    total: gantt.length,
    note: note || undefined,
    mismatch: m ? explainSchedMismatch(spec, trace, m, user, gantt) : null,
    numbers,
  };
}

function explainSchedMismatch(
  spec: SchedulingSpec,
  trace: SchedulingTrace,
  m: SchedMismatch,
  user: UserSegment[],
  gantt: SchedulingTrace["gantt"],
): MismatchExplanation {
  const e = m.expected;
  const u = user[m.index] ?? null;
  const stepAt = (time: number) => trace.steps.findIndex((s) => s.time === time);
  const stepAtOrBefore = (time: number) => Math.max(0, trace.steps.findLastIndex((s) => s.time <= time));
  const section = (k: number, prefix: string) =>
    explainSchedStep(spec, trace, k).sections.find((s) => s.title.startsWith(prefix))?.lines ?? [];
  const whyAt = (k: number) => section(k, "왜");
  const whatAt = (k: number) => section(k, "무슨 일");
  const proc = (id: string) => trace.processes.find((p) => p.id === id);

  // 학생 풀이가 정답보다 짧음
  if (!u && e) {
    const left = gantt.slice(m.index).map(segLabel);
    return {
      title: `내 풀이가 ${m.index}번째 구간에서 끝났습니다`,
      expected: left.join(" → "),
      actual: "없음",
      lines: [`시각 ${e.start} 이후에도 실행할 프로세스가 남아 있습니다. 모든 프로세스가 실행 시간을 다 채웠는지 확인하세요.`],
      focusStep: stepAtOrBefore(e.start),
    };
  }
  // 학생 풀이가 정답보다 김
  if (u && !e) {
    const end = trace.gantt.at(-1)!.end;
    return {
      title: "정답보다 구간이 많습니다",
      expected: `시각 ${end}에 모두 끝남`,
      actual: user.slice(m.index).map(segLabel).join(" → "),
      lines: [`정답은 시각 ${end}에 모든 프로세스가 끝납니다. 각 프로세스의 실행 시간을 다시 더해 보세요.`],
      focusStep: trace.steps.length - 1,
    };
  }

  const exp = e!;
  const act = u!;
  // 같은 프로세스인데 구간 끝이 다름
  if (exp.id === act.id) {
    const E = exp.end;
    const U = act.end!;
    const name = exp.id ?? "CPU 쉼";
    if (U > E) {
      const k = stepAt(E);
      return {
        title: `${iGa(name)} 시각 ${E}에 멈춰야 합니다`,
        expected: segLabel(exp),
        actual: segLabel({ ...act, start: exp.start }),
        lines: [`정답에서는 시각 ${E}에 다음 일이 일어납니다.`, ...whatAt(k), ...whyAt(k)],
        focusStep: k,
      };
    }
    const k = stepAt(U);
    const nonPreemptive = ["FCFS", "SJF", "HRN"].includes(spec.algorithm) || (spec.algorithm === "PRIORITY" && !spec.rules.preemptive);
    const generic = nonPreemptive
      ? `비선점 방식이라 ${iGa(name)} 끝날 때까지 바뀌지 않습니다.`
      : spec.algorithm === "RR"
        ? `${eunNeun(name)} 퀀텀 ${spec.quantum}을 다 쓰거나 끝날 때까지 계속 실행합니다.`
        : `시각 ${U}에 ${iGa(name)} 밀려날 만큼 더 나은 프로세스가 없습니다.`;
    const atU = k >= 0 ? [...whatAt(k), ...whyAt(k)] : [`시각 ${U}에는 새로 도착하거나 끝나는 프로세스가 없습니다.`];
    const kE = stepAt(E);
    return {
      title: `${iGa(name)} 시각 ${U}에 바뀌지 않습니다`,
      expected: segLabel(exp),
      actual: segLabel({ ...act, start: exp.start }),
      lines: [...atU, generic, `정답에서는 시각 ${E}까지 실행합니다.`, ...(kE >= 0 ? whatAt(kE) : [])],
      focusStep: k >= 0 ? k : kE,
    };
  }

  // 그 시각에 고른 프로세스가 다름
  const t = exp.start;
  const k = stepAtOrBefore(t);
  const lines: string[] = [];
  if (exp.id === null) {
    lines.push(`시각 ${t}에는 준비 큐에 기다리는 프로세스가 없어서 CPU가 쉽니다. 다음 프로세스는 시각 ${exp.end}에 도착합니다.`);
  } else if (act.id === null) {
    lines.push(`시각 ${t}에 ${iGa(exp.id)} 준비 큐에 있어서 CPU가 쉬지 않습니다.`, ...whyAt(k));
  } else {
    const p = proc(act.id);
    if (p && p.arrival > t) {
      lines.push(`${eunNeun(act.id)} 시각 ${p.arrival}에 도착하므로 시각 ${t}에는 아직 준비 큐에 없습니다.`);
    } else if (p && p.completion <= t) {
      lines.push(`${eunNeun(act.id)} 시각 ${p.completion}에 이미 끝났습니다.`);
    } else {
      const step = trace.steps[k];
      const r = step.events.find((ev) => ev.type === "dispatch" || (ev.type === "preempt" && ev.cause === "better"));
      const reason = r && "reason" in r ? r.reason : undefined;
      const uc = reason?.candidates.find((c) => c.id === act.id);
      const ec = reason?.candidates.find((c) => c.id === exp.id);
      if (spec.algorithm === "FCFS" || spec.algorithm === "RR") {
        lines.push(`준비 큐에서 ${iGa(exp.id)} ${act.id}보다 앞에 서 있습니다. ${eunNeun(spec.algorithm)} 줄 선 순서대로 실행합니다.`);
      } else if (uc && ec && uc.value !== null && ec.value !== null) {
        lines.push(
          `${act.id}: ${metricText(spec, trace, act.id, uc.value, step.time)}, ${exp.id}: ${metricText(spec, trace, exp.id, ec.value, step.time)}. ${better(spec)} 값인 ${eulReul(exp.id)} 골라야 합니다.`,
        );
      }
    }
    lines.push(...whyAt(k));
  }
  return {
    title: `시각 ${t}에 실행되는 프로세스가 다릅니다`,
    expected: segLabel(exp),
    actual: segLabel(act),
    lines,
    focusStep: k,
  };
}

// ---------- 페이지 교체 ----------

// 참조 하나에 대한 학생 입력. frames: 프레임 칸에 적은 페이지 (빈칸은 null), hit: 적중이면 true
export type PagingInputColumn = { frames: (number | null)[] | null; hit: boolean | null };

export function checkPaging(
  spec: PagingSpec,
  trace: PagingTrace,
  cols: PagingInputColumn[],
  faultsText?: string,
): CheckResult {
  const numbers: NumberCheck[] = [];
  if (faultsText?.trim())
    numbers.push({ label: "페이지 부재 횟수", user: faultsText.trim(), expected: trace.faults, ok: answerMatches(faultsText, trace.faults) });

  const filled = (c?: PagingInputColumn) => !!c && (c.hit !== null || !!c.frames?.some((f) => f !== null));
  const n = cols.reduce((last, c, k) => (filled(c) ? k + 1 : last), 0);
  const total = trace.steps.length;
  if (n === 0) return { compared: 0, total, mismatch: null, numbers };

  const user = cols.slice(0, n).map((c) => ({
    frames: c.frames?.some((f) => f !== null) ? c.frames : undefined,
    hit: c.hit ?? undefined,
  }));
  const m = diagnosePaging({ ...trace, steps: trace.steps.slice(0, n) }, user);
  return {
    compared: m ? m.index : n,
    total,
    note: n < total ? `${n}번째 참조까지 입력해서 거기까지만 비교했습니다.` : undefined,
    mismatch: m ? explainPagingMismatch(spec, trace, m) : null,
    numbers,
  };
}

function explainPagingMismatch(spec: PagingSpec, trace: PagingTrace, m: PagingMismatch): MismatchExplanation {
  const i = m.index;
  const s = trace.steps[i];
  const before = i > 0 ? trace.steps[i - 1].frames : s.frames.map(() => null);
  const list = (f: (number | null)[]) => {
    const pages = f.filter((x): x is number => x !== null);
    return pages.length ? pages.join(", ") : "비어 있음";
  };
  const why = explainPagingStep(spec, trace, i).sections.find((x) => x.title.startsWith("왜"))?.lines ?? [];
  const page = `페이지 ${s.page}`;
  const lines: string[] = [];
  const hitWrong = m.actualHit !== null && m.actualHit !== m.expectedHit;

  if (hitWrong) {
    lines.push(
      s.hit
        ? `직전 프레임(${list(before)})에 ${iGa(page)} 이미 있어서 적중입니다.`
        : `직전 프레임(${list(before)})에 ${iGa(page)} 없어서 부재입니다.`,
    );
  }
  if (m.actualFrames && !hitWrong) {
    const userSet = new Set(m.actualFrames.filter((x) => x !== null));
    if (s.hit) {
      lines.push(`${iGa(page)} 이미 프레임에 있어서 적중입니다. 적중이면 프레임은 바뀌지 않습니다.`);
    } else if (s.victim === null) {
      lines.push(`빈 프레임이 있어서 아무 페이지도 내보내지 않고 ${eulReul(page)} 넣습니다.`);
    } else {
      const removed = before.filter((x): x is number => x !== null && !userSet.has(x));
      if (removed.length === 1 && userSet.has(s.page) && removed[0] !== s.victim)
        lines.push(`내 풀이는 페이지 ${eulReul(String(removed[0]))} 내보냈지만, ${spec.algorithm}에서는 페이지 ${eulReul(String(s.victim))} 내보냅니다.`);
      lines.push(...why);
    }
  }
  if (hitWrong && !s.hit && s.victim !== null) lines.push(...why);

  const label = (frames: (number | null)[] | null, hit: boolean | null) =>
    [hit === null ? null : hit ? "적중" : "부재", frames ? `프레임 ${list(frames)}` : null].filter(Boolean).join(", ") || "입력 없음";
  return {
    title: `${i + 1}번째 참조(${page})에서 처음 달라졌습니다`,
    expected: label(m.expectedFrames, m.expectedHit),
    actual: label(m.actualFrames, m.actualHit),
    lines,
    focusStep: i,
  };
}

export const formatExpected = num;
