import { createLimiter } from "./rateLimit";

// AI 서버 경로(/api/parse, /api/explain)가 함께 쓰는 사용량 한도와 응답 도우미. 서버 코드에서만 import한다.

// SECURITY: LLM10 (Unbounded Consumption) — 모든 AI 경로가 IP별 요청·토큰 한도와 하루 전체 토큰 상한을 함께 씀
// OWASP: Top 10 for LLM Applications 2025 (v2025.1, published November 2025)
// Confidence: MODERATE — 로그인이 없어 IP 기준. 메모리 저장이라 서버 인스턴스(Vercel 함수)마다 따로 셈
// Level: Moderate
// Declined: High (등급별 한도, 공유 저장소) — 공모전 규모
// Pattern: token_budget_limiter (in-memory, shared across routes)
// Requires layering: 출력 토큰 상한(각 호출), 입력 크기 제한(각 경로)
// Applied by: llm-secure-patterns v1.0.0 / LLM Endpoint Hardening
// Date applied: 2026-12-05

const envNumber = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

// 하루 20만 토큰: gemini-3.6-flash 유료 요금으로 따져도 하루 최대 1달러 안쪽 (12. 5. 결정)
const g = globalThis as typeof globalThis & { __steposAiLimiter?: ReturnType<typeof createLimiter> };
export const aiLimiter = (g.__steposAiLimiter ??= createLimiter({
  windowMs: 10 * 60_000,
  maxRequests: envNumber("AI_MAX_REQUESTS_PER_10MIN", 10),
  maxTokens: envNumber("AI_MAX_TOKENS_PER_10MIN", 40_000),
  dailyTokens: envNumber("AI_DAILY_TOKEN_LIMIT", 200_000),
}));

export const clientIp = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

export const errorResponse = (status: number, message: string, headers?: HeadersInit) =>
  Response.json({ error: message }, { status, headers });

// 한도에 걸리면 안내 응답을, 통과하면 null을 돌려준다. fallback: AI 없이 할 수 있는 일 안내
export function checkAiLimit(ip: string, fallback: string): Response | null {
  const r = aiLimiter.check(ip);
  if (r.ok) return null;
  return errorResponse(
    429,
    r.reason === "daily"
      ? `오늘 AI 사용량이 모두 찼습니다. ${fallback}`
      : `요청이 너무 많습니다. ${Math.ceil(r.retryAfterSec / 60)}분 뒤에 다시 시도하세요.`,
    { "Retry-After": String(r.retryAfterSec) },
  );
}
