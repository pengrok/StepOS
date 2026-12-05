import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import type { ProviderOptions } from "./parseProblem";

// AI 공급사 선택은 이 파일에서만 한다. 서버 코드에서만 import한다 (API 키는 서버 환경변수에만 있음).
//
// 환경변수
//   LLM_PROVIDER  google | openai   (없으면 키가 있는 쪽을 씀)
//   LLM_MODEL     모델 이름          (없으면 아래 기본값)
//   GOOGLE_GENERATIVE_AI_API_KEY 또는 OPENAI_API_KEY

// gemini-3.6-flash: 무료 등급이 있고, 사진 읽기·형식 출력·한국어를 모두 지원 (12. 5. 결정)
// gemini-3.8-flash는 같은 요금이지만 12. 5. 시험에서 짧은 질문에도 45초 넘게 응답이 없었다
const DEFAULT_MODEL = { google: "gemini-3.6-flash", openai: "gpt-5.5" } as const;

export type LlmConfig = { provider: "google" | "openai"; modelId: string; model: LanguageModel; providerOptions?: ProviderOptions };

// Gemini 3 이후 모델은 생각(thinking) 토큰도 출력 요금으로 센다. 조건 옮기기와 짧은 설명에는 깊은 추론이
// 필요 없으므로 생각 수준을 낮춰 비용과 답변 잘림을 줄인다.
function googleOptions(modelId: string): ProviderOptions | undefined {
  return /^gemini-[34]/.test(modelId) ? { google: { thinkingConfig: { thinkingLevel: "low" } } } : undefined;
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
  return provider === "google"
    ? { provider, modelId, model: google(modelId), providerOptions: googleOptions(modelId) }
    : { provider, modelId, model: openai(modelId) };
}
