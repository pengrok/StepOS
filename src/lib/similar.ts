import { simulatePaging, simulateScheduling, type UserSegment } from "../engine";
import { checkPaging, checkScheduling, type CheckResult, type PagingInputColumn } from "./checkAnswer";
import { PAGING_ALGORITHMS, SCHED_ALGORITHMS } from "./compare";
import type { PagingSpec, SchedulingSpec } from "./schema";

// 내 풀이가 다른 알고리즘이나 다른 규칙 옵션으로 푼 정답과 처음부터 끝까지 같은지 엔진으로 확인한다.
// "어떤 규칙을 잘못 적용했나"를 추측이 아니라 엔진 결과로 말하기 위해 쓴다. AI 오답 설명의 근거로도 쓴다.

const NAME: Record<string, string> = {
  FCFS: "FCFS",
  SJF: "SJF(비선점)",
  SRTF: "SRTF(선점 SJF)",
  HRN: "HRN",
  RR: "라운드 로빈",
  PRIORITY: "우선순위",
  FIFO: "FIFO",
  LRU: "LRU",
  OPT: "OPT",
};

// 풀이 전체가 같아야 같다고 본다. 일부만 넣었으면 판단하지 않는다.
function sameAll(r: CheckResult): boolean {
  if (r.numbers.some((n) => !n.ok)) return false;
  const sequenceGiven = r.compared > 0 || r.mismatch !== null;
  if (sequenceGiven) return !r.mismatch && r.compared === r.total;
  return r.numbers.length > 0;
}

export function schedVariants(spec: SchedulingSpec): { label: string; spec: SchedulingSpec }[] {
  const out: { label: string; spec: SchedulingSpec }[] = [];
  const hasPriority = spec.processes.every((p) => p.priority !== undefined);
  for (const algorithm of SCHED_ALGORITHMS) {
    if (algorithm === spec.algorithm) continue;
    if (algorithm === "RR" && spec.quantum === undefined) continue;
    if (algorithm === "PRIORITY" && !hasPriority) continue;
    out.push({ label: `${NAME[algorithm]} 알고리즘`, spec: { ...spec, algorithm } });
  }
  const r = spec.rules;
  out.push({
    label: r.tieBreak === "input" ? "같은 시각 도착을 이름 순으로 줄 세움" : "같은 시각 도착을 입력 순서로 줄 세움",
    spec: { ...spec, rules: { ...r, tieBreak: r.tieBreak === "input" ? "id" : "input" } },
  });
  if (spec.algorithm === "RR")
    out.push({
      label: r.rrArrivalFirst ? "퀀텀이 끝난 프로세스를 새로 도착한 프로세스보다 먼저 줄 세움" : "새로 도착한 프로세스를 퀀텀이 끝난 프로세스보다 먼저 줄 세움",
      spec: { ...spec, rules: { ...r, rrArrivalFirst: !r.rrArrivalFirst } },
    });
  if (spec.algorithm === "PRIORITY") {
    out.push({
      label: r.preemptive ? "비선점 우선순위" : "선점형 우선순위",
      spec: { ...spec, rules: { ...r, preemptive: !r.preemptive } },
    });
    out.push({
      label: r.lowerIsHigher ? "우선순위 숫자가 클수록 높음" : "우선순위 숫자가 작을수록 높음",
      spec: { ...spec, rules: { ...r, lowerIsHigher: !r.lowerIsHigher } },
    });
  }
  return out;
}

// 내 풀이와 같은 정답이 나오는 조건 (최대 3개)
export function similarScheduling(
  spec: SchedulingSpec,
  input: { segments: UserSegment[]; avgWaiting?: string; avgTurnaround?: string },
): string[] {
  return schedVariants(spec)
    .filter((v) => sameAll(checkScheduling(v.spec, simulateScheduling(v.spec), input)))
    .map((v) => v.label)
    .slice(0, 3);
}

export function similarPaging(spec: PagingSpec, cols: PagingInputColumn[], faultsText?: string): string[] {
  return PAGING_ALGORITHMS.filter((a) => a !== spec.algorithm)
    .map((algorithm) => ({ ...spec, algorithm }))
    .filter((s) => sameAll(checkPaging(s, simulatePaging(s), cols, faultsText)))
    .map((s) => `${NAME[s.algorithm]} 알고리즘`);
}
