import { describe, expect, it } from "vitest";
import { simulate, type PagingTrace, type SchedulingTrace } from "../engine";
import { answerMatches, checkPaging, checkScheduling, parseUserGantt, type PagingInputColumn } from "./checkAnswer";
import { PagingSpecSchema, SchedulingSpecSchema } from "./schema";

const P = (id: string, arrival: number, burst: number, priority?: number) => ({ id, arrival, burst, priority });

function sched(input: object) {
  const spec = SchedulingSpecSchema.parse({ kind: "scheduling", ...input });
  return { spec, trace: simulate(spec) as SchedulingTrace, ids: spec.processes.map((p) => p.id) };
}
const all = (r: { title: string; lines: string[] } | null) => (r ? [r.title, ...r.lines].join("\n") : "");

describe("간트 차트 입력 해석", () => {
  const ids = ["P1", "P2", "P3", "P4"];
  it("순서만", () => {
    expect(parseUserGantt("P1 P2 P4 P1 P3", ids).segments.map((s) => s.id)).toEqual(["P1", "P2", "P4", "P1", "P3"]);
  });
  it("구간 형식 여러 가지", () => {
    const want = [
      { id: "P1", start: 0, end: 1 },
      { id: "P2", start: 1, end: 5 },
    ];
    expect(parseUserGantt("P1 0-1, P2 1-5", ids).segments).toEqual(want);
    expect(parseUserGantt("P1(0-1) P2(1-5)", ids).segments).toEqual(want);
    expect(parseUserGantt("0 P1 1 P2 5", ids).segments).toEqual(want);
    expect(parseUserGantt("p1 → p2 5", ids).segments.map((s) => s.id)).toEqual(["P1", "P2"]);
  });
  it("CPU 쉼, 이어지는 같은 프로세스 합치기, 모르는 낱말", () => {
    const r = parseUserGantt("쉼 2 P1 4 P1 6 X9", ids);
    expect(r.segments).toEqual([
      { id: null, start: 0, end: 2 },
      { id: "P1", start: 2, end: 6 },
    ]);
    expect(r.unknown).toEqual(["X9"]);
  });
});

describe("평균 시간 답 비교", () => {
  it("반올림, 분수, 정수", () => {
    expect(answerMatches("5.67", 17 / 3)).toBe(true);
    expect(answerMatches("5.7", 17 / 3)).toBe(true);
    expect(answerMatches("17/3", 17 / 3)).toBe(true);
    expect(answerMatches("6", 17 / 3)).toBe(false);
    expect(answerMatches("6.5", 6.5)).toBe(true);
    expect(answerMatches("6.50", 6.5)).toBe(true);
    expect(answerMatches("6.6", 6.5)).toBe(false);
    expect(answerMatches("abc", 1)).toBe(false);
  });
});

describe("스케줄링 풀이 진단", () => {
  const srtf = sched({ algorithm: "SRTF", processes: [P("P1", 0, 8), P("P2", 1, 4), P("P3", 2, 9), P("P4", 3, 5)] });
  const run = (text: string, extra: object = {}) =>
    checkScheduling(srtf.spec, srtf.trace, { segments: parseUserGantt(text, srtf.ids).segments, ...extra });

  it("모두 맞음", () => {
    const r = run("P1 0-1 P2 1-5 P4 5-10 P1 10-17 P3 17-26", { avgWaiting: "6.5", avgTurnaround: "13" });
    expect(r.mismatch).toBeNull();
    expect(r.compared).toBe(5);
    expect(r.numbers.map((n) => n.ok)).toEqual([true, true]);
  });

  it("선점을 빠뜨림: 시각 1에 멈춰야 하고, P2가 선점하는 이유를 보여 준다", () => {
    const r = run("P1 0-8 P2 8-12");
    expect(r.mismatch!.title).toBe("P1이 시각 1에 멈춰야 합니다");
    expect(all(r.mismatch)).toContain("P2: 남은 시간 4, P1: 남은 시간 7");
    expect(srtf.trace.steps[r.mismatch!.focusStep].time).toBe(1);
  });

  it("다른 프로세스를 고름: 남은 시간 비교", () => {
    const r = run("P1 P2 P3");
    expect(r.mismatch!.title).toBe("시각 5에 실행되는 프로세스가 다릅니다");
    expect(all(r.mismatch)).toContain("P3: 남은 시간 9, P4: 남은 시간 5. 가장 작은 값인 P4를 골라야 합니다");
    expect(r.note).toContain("실행 순서만");
  });

  it("아직 도착하지 않은 프로세스를 고름", () => {
    const f = sched({ algorithm: "FCFS", processes: [P("A", 0, 3), P("B", 5, 2), P("C", 1, 2)] });
    // 정답: A 0-3, C 3-5, B 5-7
    const r = checkScheduling(f.spec, f.trace, { segments: parseUserGantt("A B C", f.ids).segments });
    expect(r.mismatch!.title).toBe("시각 3에 실행되는 프로세스가 다릅니다");
    expect(all(r.mismatch)).toContain("B는 시각 5에 도착하므로 시각 3에는 아직 준비 큐에 없습니다");
  });

  it("CPU 쉼: 적지 않으면 빼고 비교, 적으면 끝 시각까지 비교", () => {
    const f = sched({ algorithm: "FCFS", processes: [P("A", 0, 3), P("B", 5, 2)] });
    // 정답: A 0-3, 쉼 3-5, B 5-7
    const noIdle = checkScheduling(f.spec, f.trace, { segments: parseUserGantt("A 3 B 7", f.ids).segments });
    expect(noIdle.mismatch).toBeNull();
    expect(noIdle.note).toContain("CPU가 쉬는 구간은 빼고");
    const idle = checkScheduling(f.spec, f.trace, { segments: parseUserGantt("A 3 쉼 4 B 6", f.ids).segments });
    expect(idle.mismatch!.title).toBe("CPU 쉼이 시각 4에 바뀌지 않습니다");
  });

  it("비선점에서 너무 일찍 바꿈", () => {
    const s = sched({ algorithm: "SJF", processes: [P("P1", 0, 7), P("P2", 2, 4), P("P3", 4, 1), P("P4", 5, 4)] });
    const r = checkScheduling(s.spec, s.trace, { segments: parseUserGantt("P1 4 P3 5", s.ids).segments });
    expect(r.mismatch!.title).toBe("P1이 시각 4에 바뀌지 않습니다");
    expect(all(r.mismatch)).toContain("비선점 방식이라 P1이 끝날 때까지 바뀌지 않습니다");
  });

  it("RR: 줄 선 순서를 근거로 든다", () => {
    const rr = sched({ algorithm: "RR", quantum: 2, processes: [P("P1", 0, 5), P("P2", 1, 3), P("P3", 2, 1), P("P4", 3, 2), P("P5", 4, 3)] });
    const r = checkScheduling(rr.spec, rr.trace, { segments: parseUserGantt("P1 P2 P3 P4", rr.ids).segments });
    expect(r.mismatch!.title).toBe("시각 5에 실행되는 프로세스가 다릅니다");
    expect(all(r.mismatch)).toContain("준비 큐에서 P1이 P4보다 앞에 서 있습니다");
    expect(all(r.mismatch)).toContain("1. P1: 시각 2에 퀀텀이 끝나 다시 섬");
  });

  it("풀이가 짧거나 김", () => {
    expect(run("P1 P2").mismatch!.title).toBe("내 풀이가 2번째 구간에서 끝났습니다");
    expect(run("P1 P2 P4 P1 P3 P2").mismatch!.title).toBe("정답보다 구간이 많습니다");
  });

  it("평균만 넣어도 비교한다", () => {
    const r = run("", { avgWaiting: "7" });
    expect(r.compared).toBe(0);
    expect(r.numbers).toEqual([{ label: "평균 대기 시간", user: "7", expected: 6.5, ok: false }]);
  });
});

describe("페이지 교체 풀이 진단", () => {
  const spec = PagingSpecSchema.parse({ kind: "paging", algorithm: "LRU", frames: 3, references: [7, 0, 1, 2, 0, 3, 0, 4] });
  const trace = simulate(spec) as PagingTrace;
  const col = (frames: (number | null)[] | null, hit: boolean | null): PagingInputColumn => ({ frames, hit });

  it("교체할 페이지를 FIFO처럼 고른 실수", () => {
    // 정답(LRU): 7F 0F 1F 2F(7 교체) 0H 3F(1 교체) — 학생은 3 참조에서 0을 내보냄
    const cols = [
      col([7, null, null], false),
      col([7, 0, null], false),
      col([7, 0, 1], false),
      col([2, 0, 1], false),
      col([2, 0, 1], true),
      col([2, 3, 1], false),
    ];
    const r = checkPaging(spec, trace, cols);
    expect(r.mismatch!.title).toBe("6번째 참조(페이지 3)에서 처음 달라졌습니다");
    expect(all(r.mismatch)).toContain("내 풀이는 페이지 0을 내보냈지만, LRU에서는 페이지 1을 내보냅니다");
    expect(all(r.mismatch)).toContain("페이지 0: 마지막 사용 5번째 참조");
    expect(r.note).toBe("6번째 참조까지 입력해서 거기까지만 비교했습니다.");
  });

  it("적중·부재만 표시", () => {
    // 정답: 7F 0F 1F 2F 0H 3F 0H 4F
    const marks = [false, false, false, false, true, false, true, false].map((h) => col(null, h));
    expect(checkPaging(spec, trace, marks).mismatch).toBeNull();
    marks[4] = col(null, false);
    const r = checkPaging(spec, trace, marks);
    expect(all(r.mismatch)).toContain("직전 프레임(2, 0, 1)에 페이지 0이 이미 있어서 적중입니다");
  });

  it("부재 횟수만 넣어도 비교한다", () => {
    const r = checkPaging(spec, trace, [], "6");
    expect(r.numbers[0]).toMatchObject({ expected: 6, ok: true });
  });
});
