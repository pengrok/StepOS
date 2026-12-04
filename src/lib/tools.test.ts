import { describe, expect, it } from "vitest";
import { simulate, type PagingTrace, type SchedulingTrace } from "../engine";
import { comparePaging, compareScheduling } from "./compare";
import { pagingQuestion, schedQuestion } from "./predict";
import { PagingSpecSchema, SchedulingSpecSchema } from "./schema";
import { makeVariant } from "./variant";

const P = (id: string, arrival: number, burst: number, priority?: number) => ({ id, arrival, burst, priority });
const srtfSpec = SchedulingSpecSchema.parse({
  kind: "scheduling",
  algorithm: "SRTF",
  processes: [P("P1", 0, 8), P("P2", 1, 4), P("P3", 2, 9), P("P4", 3, 5)],
});
const belady = PagingSpecSchema.parse({ kind: "paging", algorithm: "FIFO", frames: 3, references: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5] });

describe("알고리즘 비교", () => {
  it("스케줄링: 우선순위 값이 없으면 우선순위는 비교하지 않는다", () => {
    const rows = compareScheduling(srtfSpec, 4);
    expect(rows.map((r) => r.algorithm)).toEqual(["FCFS", "SJF", "SRTF", "HRN", "RR", "PRIORITY"]);
    const byAlg = Object.fromEntries(rows.map((r) => [r.algorithm, r]));
    expect(byAlg.SRTF).toMatchObject({ avgWaiting: 6.5 });
    expect(byAlg.PRIORITY).toMatchObject({ unavailable: expect.stringContaining("우선순위") });
    // SRTF는 평균 대기 시간이 가장 짧다
    const waits = rows.flatMap((r) => ("avgWaiting" in r ? [r.avgWaiting] : []));
    expect(Math.min(...waits)).toBe(6.5);
  });

  it("페이지 교체: 같은 프레임 수에서 OPT가 가장 적고, 벨레이디의 모순을 찾는다", () => {
    const r = comparePaging(belady);
    expect(r.rows.map((x) => [x.algorithm, x.faults])).toEqual([
      ["FIFO", 9],
      ["LRU", 10],
      ["OPT", 7],
    ]);
    expect(r.byFrames.map((x) => x.frames)).toEqual([1, 2, 3, 4, 5]);
    expect(r.byFrames[3].faults).toEqual({ FIFO: 10, LRU: 8, OPT: 6 });
    expect(r.belady).toEqual([{ from: 3, to: 4 }]);
  });
});

describe("먼저 예측하기", () => {
  it("스케줄링: 고를 것이 둘 이상일 때만 묻는다", () => {
    const t = simulate(srtfSpec) as SchedulingTrace;
    expect(schedQuestion(t, 0)).toMatchObject({ prompt: "시각 1부터 CPU를 쓰는 프로세스는?", answer: "P2" });
    expect(schedQuestion(t, 0)!.choices.map((c) => c.key)).toEqual(["P1", "P2"]);
    const solo = simulate(SchedulingSpecSchema.parse({ kind: "scheduling", algorithm: "FCFS", processes: [P("A", 0, 2), P("B", 5, 1)] })) as SchedulingTrace;
    expect(schedQuestion(solo, 0)).toBeNull();
    expect(schedQuestion(t, t.steps.length - 1)).toBeNull();
  });

  it("페이지 교체: 적중, 빈 프레임, 교체할 페이지", () => {
    const t = simulate(belady) as PagingTrace;
    expect(pagingQuestion(t, 0)).toMatchObject({ answer: "empty" });
    const q = pagingQuestion(t, 2)!; // 다음 참조 4, 프레임 1 2 3 가득
    expect(q.choices.map((c) => c.key)).toEqual(["hit", "victim:1", "victim:2", "victim:3"]);
    expect(q.answer).toBe("victim:1");
    expect(pagingQuestion(t, 6)).toMatchObject({ answer: "hit" }); // 다음 참조 1은 적중
  });
});

describe("변형 문제", () => {
  it("알고리즘, 개수, 규칙은 그대로 두고 수치만 바꾼다", () => {
    const pri = SchedulingSpecSchema.parse({
      kind: "scheduling",
      algorithm: "PRIORITY",
      processes: [P("A", 0, 3, 2), P("B", 1, 5, 1), P("C", 2, 2, 3)],
      rules: { preemptive: true },
    });
    const v = makeVariant(pri, 42);
    expect(v).not.toEqual(pri);
    expect(v).toMatchObject({ kind: "scheduling", algorithm: "PRIORITY", rules: pri.rules });
    if (v.kind !== "scheduling") return;
    expect(v.processes.map((p) => p.id)).toEqual(["A", "B", "C"]);
    expect(v.processes.every((p) => p.priority !== undefined && p.burst >= 1)).toBe(true);
    expect(makeVariant(pri, 42)).toEqual(v); // 같은 seed면 같은 문제
  });

  it("모두 0에 도착하는 문제는 변형도 모두 0에 도착", () => {
    const s = SchedulingSpecSchema.parse({ kind: "scheduling", algorithm: "SJF", processes: [P("P1", 0, 6), P("P2", 0, 8), P("P3", 0, 7)] });
    const v = makeVariant(s, 7);
    expect(v.kind === "scheduling" && v.processes.every((p) => p.arrival === 0)).toBe(true);
  });

  it("페이지 교체: 같은 길이, 같은 프레임 수, 원래 쓰던 페이지 번호만", () => {
    const v = makeVariant(belady, 3);
    expect(v).toMatchObject({ kind: "paging", algorithm: "FIFO", frames: 3 });
    if (v.kind !== "paging") return;
    expect(v.references).toHaveLength(12);
    expect(v.references.every((p) => [1, 2, 3, 4, 5].includes(p))).toBe(true);
    expect(v.references).not.toEqual(belady.references);
  });
});
