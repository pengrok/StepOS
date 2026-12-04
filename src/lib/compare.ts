import { simulatePaging, simulateScheduling } from "../engine";
import type { PagingAlgorithm, PagingSpec, SchedulingAlgorithm, SchedulingSpec } from "./schema";

// 같은 문제에 여러 알고리즘을 적용해 결과를 비교한다. 수치는 모두 엔진 값이다.

export const SCHED_ALGORITHMS: SchedulingAlgorithm[] = ["FCFS", "SJF", "SRTF", "HRN", "RR", "PRIORITY"];
export const PAGING_ALGORITHMS: PagingAlgorithm[] = ["FIFO", "LRU", "OPT"];

export type SchedCompareRow =
  | { algorithm: SchedulingAlgorithm; spec: SchedulingSpec; avgWaiting: number; avgTurnaround: number; avgResponse: number }
  | { algorithm: SchedulingAlgorithm; unavailable: string };

export function compareScheduling(spec: SchedulingSpec, quantum: number): SchedCompareRow[] {
  return SCHED_ALGORITHMS.map((algorithm) => {
    if (algorithm === "PRIORITY" && spec.processes.some((p) => p.priority === undefined))
      return { algorithm, unavailable: "문제에 우선순위 값이 없습니다" };
    const s: SchedulingSpec = { ...spec, algorithm, quantum: algorithm === "RR" ? quantum : spec.quantum };
    const t = simulateScheduling(s);
    return { algorithm, spec: s, avgWaiting: t.avgWaiting, avgTurnaround: t.avgTurnaround, avgResponse: t.avgResponse };
  });
}

export type PagingCompareRow = { algorithm: PagingAlgorithm; spec: PagingSpec; faults: number; hits: number };

export function comparePaging(spec: PagingSpec): {
  rows: PagingCompareRow[];
  byFrames: { frames: number; faults: Record<PagingAlgorithm, number> }[];
  belady: { from: number; to: number }[]; // FIFO에서 프레임을 늘렸는데 부재가 늘어난 곳
} {
  const run = (algorithm: PagingAlgorithm, frames: number) => simulatePaging({ ...spec, algorithm, frames });
  const rows = PAGING_ALGORITHMS.map((algorithm) => {
    const t = run(algorithm, spec.frames);
    return { algorithm, spec: { ...spec, algorithm }, faults: t.faults, hits: t.hits };
  });
  // 프레임 1개부터 서로 다른 페이지 수까지 (그 이상은 처음 적재만 부재라 모두 같음)
  const distinct = new Set(spec.references).size;
  const max = Math.min(10, Math.max(distinct, spec.frames));
  const byFrames = Array.from({ length: max }, (_, k) => {
    const frames = k + 1;
    return {
      frames,
      faults: Object.fromEntries(PAGING_ALGORITHMS.map((a) => [a, run(a, frames).faults])) as Record<PagingAlgorithm, number>,
    };
  });
  const belady = byFrames
    .slice(1)
    .filter((r, k) => r.faults.FIFO > byFrames[k].faults.FIFO)
    .map((r) => ({ from: r.frames - 1, to: r.frames }));
  return { rows, byFrames, belady };
}
