import { generateText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLlm, withFallback } from "./llm";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};
const reply = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage,
  warnings: [],
});

// 답을 주지 않고 취소될 때까지 기다리는 모델 (멈춘 Gemini 흉내)
const stalled = () =>
  new MockLanguageModelV4({
    modelId: "slow",
    doGenerate: (opts) =>
      new Promise((_, reject) => opts.abortSignal?.addEventListener("abort", () => reject(opts.abortSignal?.reason))),
  });
const answers = (text: string, modelId = "spare") => new MockLanguageModelV4({ modelId, doGenerate: async () => reply(text) });

describe("느린 모델 대신 다른 모델로 다시 묻기", () => {
  beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("첫 모델이 제때 답하면 그 답을 쓴다", async () => {
    const spare = answers("예비");
    const r = await generateText({ model: withFallback(answers("첫 답", "main"), spare, 50), prompt: "안녕" });
    expect(r.text).toBe("첫 답");
    expect(spare.doGenerateCalls).toHaveLength(0);
  });

  it("첫 모델이 정해진 시간 안에 답하지 않으면 두 번째 모델의 답을 쓴다", async () => {
    const spare = answers("예비 답");
    const r = await generateText({ model: withFallback(stalled(), spare, 50), prompt: "안녕" });
    expect(r.text).toBe("예비 답");
    expect(spare.doGenerateCalls).toHaveLength(1);
    expect(String(vi.mocked(console.warn).mock.calls[0][0])).toContain("답 없음");
  });

  it("첫 모델이 오류를 내도 두 번째 모델로 다시 묻는다", async () => {
    const broken = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("503 과부하");
      },
    });
    const r = await generateText({ model: withFallback(broken, answers("예비 답"), 50), prompt: "안녕", maxRetries: 0 });
    expect(r.text).toBe("예비 답");
  });

  it("요청한 쪽이 취소했으면 다시 묻지 않는다", async () => {
    const spare = answers("예비 답");
    const call = generateText({
      model: withFallback(stalled(), spare, 5_000),
      prompt: "안녕",
      abortSignal: AbortSignal.timeout(30),
      maxRetries: 0,
    });
    await expect(call).rejects.toThrow();
    expect(spare.doGenerateCalls).toHaveLength(0);
  });
});

describe("모델 설정", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("Gemini는 기본으로 예비 모델을 붙인다", () => {
    vi.stubEnv("LLM_PROVIDER", "google");
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    vi.stubEnv("LLM_MODEL", "");
    vi.stubEnv("LLM_FALLBACK_MODEL", "");
    const llm = getLlm();
    expect(llm?.modelId).toBe("gemini-3.6-flash");
    expect(llm?.providerOptions).toEqual({ google: { thinkingConfig: { thinkingLevel: "low" } } });
    expect(llm?.fallbackModelId).toBe("gemini-3.5-flash-lite");
  });

  it("LLM_FALLBACK_MODEL=none이면 예비 모델을 쓰지 않는다", () => {
    vi.stubEnv("LLM_PROVIDER", "google");
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    vi.stubEnv("LLM_FALLBACK_MODEL", "none");
    expect(getLlm()?.fallbackModelId).toBeNull();
  });

  it("키가 없으면 AI를 쓰지 않는다", () => {
    vi.stubEnv("LLM_PROVIDER", "google");
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    expect(getLlm()).toBeNull();
  });
});
