import { describe, expect, it } from "vitest";
import { simulate } from "../engine";
import { PRACTICE, ganttText } from "./practice";

// 손으로 계산한 연습문제 답과 엔진 결과를 대조한다
describe("연습문제 20개 정확도 점검", () => {
  it("문제는 20개이고 알고리즘 9종을 모두 다룬다", () => {
    expect(PRACTICE).toHaveLength(20);
    expect(new Set(PRACTICE.map((p) => p.spec.algorithm)).size).toBe(9);
    expect(new Set(PRACTICE.map((p) => p.id)).size).toBe(20);
  });

  it.each(PRACTICE.map((p) => [p.id, p.title, p] as const))("%s %s", (_id, _title, p) => {
    const t = simulate(p.spec);
    if (t.kind === "scheduling") {
      if (p.answer.gantt) expect(ganttText(t.gantt)).toBe(p.answer.gantt);
      if (p.answer.avgWaiting !== undefined) expect(t.avgWaiting).toBeCloseTo(p.answer.avgWaiting, 9);
      if (p.answer.avgTurnaround !== undefined) expect(t.avgTurnaround).toBeCloseTo(p.answer.avgTurnaround, 9);
    } else {
      expect(t.faults).toBe(p.answer.faults);
    }
  });
});
