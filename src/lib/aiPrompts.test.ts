import { describe, expect, it } from "vitest";
import { EXAMPLES } from "./aiExamples";
import { missingInProblemText, prepareExplain, renderExamples, systemFor, ungroundedNumbers } from "./aiExplain";
import { OFF_TOPIC_REPLY } from "./aiPrompts";

describe("좋은 답 예시", () => {
  it.each(EXAMPLES.map((e) => [e.id, e] as const))("%s: 요청이 유효하고 답의 숫자가 모두 사실 안에 있다", (_, e) => {
    const r = prepareExplain(e.request);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    if (e.task === "problem") {
      expect(missingInProblemText(r.job.spec!, e.answer)).toEqual([]);
      return;
    }
    if (e.answer === OFF_TOPIC_REPLY) return;
    expect(ungroundedNumbers(e.answer, r.job.facts, r.job.question ?? "")).toEqual([]);
  });

  it("설명 예시는 한 문단이고 마크다운을 쓰지 않는다", () => {
    for (const e of EXAMPLES.filter((x) => x.task !== "problem")) {
      expect(e.answer).not.toMatch(/\n|\*\*|^#|^- /m);
    }
  });
});

describe("지시문 조립", () => {
  it.each(["step", "walkthrough", "mistake"] as const)("%s: 지식, 예시, 마지막 지시 순서로 들어간다", (task) => {
    const s = systemFor(task);
    const at = (tag: string) => s.indexOf(tag);
    expect(at("<role>")).toBe(0);
    expect(at("<knowledge>")).toBeGreaterThan(0);
    expect(at("<examples>")).toBeGreaterThan(at("<answer_shape>"));
    expect(at("<final_instruction>")).toBeGreaterThan(at("<examples>"));
    expect(s.trimEnd().endsWith("</final_instruction>")).toBe(true);
  });

  it("예시 사실은 실제 엔진 값으로 만든다", () => {
    expect(renderExamples("step")).toContain("준비 큐(앞→뒤): P4, P5, P2");
    expect(renderExamples("walkthrough")).toContain("<답>");
  });

  it("변형 문제 글에는 운영체제 지식을 넣지 않는다 (조건 옮기기만)", () => {
    expect(systemFor("problem")).not.toContain("<knowledge>");
    expect(systemFor("problem")).toContain("<examples>");
  });
});

describe("숫자 근거 검사", () => {
  it("이름에 붙은 숫자는 빼고, 1.50과 1.5는 같은 값으로 본다", () => {
    expect(ungroundedNumbers("P3의 응답 비율은 1.5입니다.", "D: 1.50")).toEqual([]);
    expect(ungroundedNumbers("P2가 시각 6에 끝납니다.", "P2 시각 5")).toEqual(["6"]);
  });
});

describe("예시가 가리키는 단계", () => {
  it("예시 요청의 단계가 답이 말하는 시각과 같다", () => {
    const at = (id: string) => {
      const e = EXAMPLES.find((x) => x.id === id)!;
      const r = prepareExplain(e.request);
      return r.ok ? r.job.facts.match(/지금 보는 단계: ([^\n]+)/)?.[1] : null;
    };
    expect(at("W1")).toMatch(/^시각 1 /);
    expect(at("S1")).toMatch(/^시각 5 /);
    expect(at("S2")).toMatch(/^시각 10 /);
    expect(at("W2")).toMatch(/^4번째 참조/);
  });
});

describe("문제 종류별 지식과 예시", () => {
  it("스케줄링 문제에는 페이지 교체 지식과 예시를 넣지 않는다 (그 반대도)", () => {
    const sched = systemFor("step", "scheduling");
    expect(sched).toContain("SRTF(선점 SJF)");
    expect(sched).not.toContain("LRU: 가장 오랫동안");
    expect(sched).not.toContain("참조열:");
    const paging = systemFor("walkthrough", "paging");
    expect(paging).toContain("LRU: 가장 오랫동안");
    expect(paging).not.toContain("HRN: 비선점이다");
  });

  it("종류마다 단계 질문 예시가 하나 이상 있다", () => {
    for (const kind of ["scheduling", "paging"] as const)
      for (const task of ["step", "walkthrough", "mistake"] as const) expect(renderExamples(task, kind)).toContain("<example>");
  });
});

describe("사용량에 세는 토큰", () => {
  it("캐시에서 읽은 입력 토큰은 4분의 1만 센다", async () => {
    const { billedTokens } = await import("./parseProblem");
    expect(billedTokens({ totalTokens: 5000, inputTokenDetails: { cacheReadTokens: 4000 } })).toBe(2000);
    expect(billedTokens({ totalTokens: 300 })).toBe(300);
  });
});
