import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import type { ProviderOptions } from "./parseProblem";

// AI 공급사 선택은 이 파일에서만 한다. 서버 코드에서만 import한다 (API 키는 서버 환경변수에만 있음).
//
// 환경변수
//   LLM_PROVIDER  google | openai   (없으면 키가 있는 쪽을 씀)
//   LLM_MODEL     모델 이름          (없으면 아래 기본값)
//   LLM_FALLBACK_MODEL  첫 모델이 늦거나 실패하면 다시 물을 모델 (none이면 쓰지 않음)
//   GOOGLE_GENERATIVE_AI_API_KEY 또는 OPENAI_API_KEY

// gemini-3.6-flash: 무료 등급이 있고, 사진 읽기·형식 출력·한국어를 모두 지원 (12. 5. 결정)
// gemini-3.8-flash는 같은 요금이지만 12. 5. 시험에서 짧은 질문에도 45초 넘게 응답이 없었다
const DEFAULT_MODEL = { google: "gemini-3.6-flash", openai: "gpt-5.5" } as const;

// gemini-3.6-flash는 보통 1~6초에 답하지만 12. 5. 시험에서 네 번에 한 번꼴로 20초 넘게 멈췄다.
// 그때는 기다리지 않고 gemini-3.5-flash-lite(무료, 같은 시험에서 멈춤 없음)로 다시 묻는다.
const DEFAULT_FALLBACK = { google: "gemini-3.5-flash-lite", openai: null } as const;
export const FALLBACK_AFTER_MS = 12_000;

export type LlmConfig = {
  provider: "google" | "openai";
  modelId: string;
  fallbackModelId: string | null;
  model: LanguageModel;
  providerOptions?: ProviderOptions; // 조건 옮기기·문제 글처럼 추론이 거의 필요 없는 일 (생각 수준 low)
  explainProviderOptions?: ProviderOptions; // 단계 질문·설명·오답 원인처럼 이유를 따져야 하는 일 (생각 수준 medium)
};

type ModelV4 = Extract<LanguageModel, { specificationVersion: "v4" }>;

// 첫 모델이 정해진 시간 안에 답하지 않거나 오류를 내면 같은 요청을 두 번째 모델에 보낸다.
// 요청한 쪽이 직접 취소했을 때(전체 시간 초과 등)는 다시 묻지 않는다.
export function withFallback(primary: ModelV4, fallback: ModelV4, afterMs = FALLBACK_AFTER_MS): ModelV4 {
  return {
    specificationVersion: "v4",
    provider: primary.provider,
    modelId: primary.modelId,
    supportedUrls: primary.supportedUrls,
    async doGenerate(options) {
      const outer = options.abortSignal;
      const timer = AbortSignal.timeout(afterMs);
      try {
        return await primary.doGenerate({ ...options, abortSignal: outer ? AbortSignal.any([outer, timer]) : timer });
      } catch (e) {
        if (outer?.aborted) throw e;
        const reason = timer.aborted ? `${afterMs / 1000}초 안에 답 없음` : e instanceof Error ? e.message.slice(0, 200) : "오류";
        console.warn(JSON.stringify({ llm: "fallback", from: primary.modelId, to: fallback.modelId, reason }));
        return fallback.doGenerate(options);
      }
    },
    doStream: (options) => primary.doStream(options),
  };
}

// Gemini 3 이후 모델은 생각(thinking) 토큰도 출력 요금으로 센다. 조건 옮기기와 문제 글에는 깊은 추론이
// 필요 없으므로 low로, 왜 그런지 따져야 하는 설명에는 medium으로 둔다 (12. 7. 답변 품질 개선).
// 생각 토큰은 출력 한도에서도 빠지므로 설명의 maxOutputTokens를 넉넉히 둔다 (aiExplain.ts).
function googleOptions(modelId: string, level: "low" | "medium"): ProviderOptions | undefined {
  return /^gemini-[34]/.test(modelId) ? { google: { thinkingConfig: { thinkingLevel: level } } } : undefined;
}

export function getLlm(): LlmConfig | null {
  const env = process.env;
  const provider =
    env.LLM_PROVIDER === "google" || env.LLM_PROVIDER === "openai"
      ? env.LLM_PROVIDER
      : env.GOOGLE_GENERATIVE_AI_API_KEY
        ? "google"
        : env.OPENAI_API_KEY
          ? "openai"
          : null;
  if (!provider) return null;
  const hasKey = provider === "google" ? !!env.GOOGLE_GENERATIVE_AI_API_KEY : !!env.OPENAI_API_KEY;
  if (!hasKey) return null;
  const modelId = env.LLM_MODEL || DEFAULT_MODEL[provider];
  const wanted = env.LLM_FALLBACK_MODEL === "none" ? null : env.LLM_FALLBACK_MODEL || DEFAULT_FALLBACK[provider];
  const fallbackModelId = wanted && wanted !== modelId ? wanted : null;
  const make = provider === "google" ? google : openai;
  const model = fallbackModelId ? withFallback(make(modelId), make(fallbackModelId)) : make(modelId);
  // 두 Gemini 모델은 같은 생각 수준 옵션을 받는다
  return provider === "google"
    ? {
        provider,
        modelId,
        fallbackModelId,
        model,
        providerOptions: googleOptions(modelId, "low"),
        explainProviderOptions: googleOptions(modelId, "medium"),
      }
    : { provider, modelId, fallbackModelId, model };
}
