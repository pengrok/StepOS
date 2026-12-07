import { aiLimiter, checkAiLimit, clientIp, errorResponse as error } from "@/lib/aiGuard";
import { EXPLAIN_LIMITS, prepareExplain, runExplain } from "@/lib/aiExplain";
import { getLlm } from "@/lib/llm";

// POST /api/explain (JSON) → { text } 또는 { error }
//   { type: "step", spec, step, question }   지금 보는 단계에 대한 질문
//   { type: "mistake", spec, answer }        내 풀이가 틀린 이유
// 서버가 문제 조건을 검증하고 엔진을 다시 돌려 사실을 만든다. 브라우저가 보낸 결과나 해설은 받지 않는다.

// SECURITY: LLM10 (Unbounded Consumption) — 요청 크기·질문 길이 제한, 출력 토큰 상한, 사용량 한도(aiGuard, /api/parse와 공유), 30초 시간 제한, 키는 서버 환경변수에만
// OWASP: Top 10 for LLM Applications 2025 (v2025.1, published November 2025)
// Confidence: MODERATE — 로그인이 없어 IP 기준 제한. 한도는 서버 인스턴스마다 따로 셈
// Level: Moderate
// Declined: High (등급별 한도, 주입 분류기) — 로그인 없는 공모전 앱
// Pattern: token_budget_limiter + server_side_grounding
// Requires layering: 근거 한정과 데이터 태그(aiExplain), 틀린 곳이 없으면 AI를 부르지 않음
// Applied by: llm-secure-patterns v1.0.0 / LLM Endpoint Hardening
// Date applied: 2026-12-05

export const maxDuration = 60;

export async function POST(request: Request) {
  const llm = getLlm();
  if (!llm) return error(503, "AI 설명이 아직 설정되지 않았습니다. 화면의 해설(엔진 값)을 참고하세요.");

  const raw = await request.text().catch(() => "");
  if (raw.length > EXPLAIN_LIMITS.bodyChars) return error(413, "요청이 너무 큽니다.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return error(400, "요청 형식이 올바르지 않습니다.");
  }

  // 검증과 엔진 계산은 AI 사용량을 쓰지 않으므로 한도 검사 전에 한다
  const prepared = prepareExplain(body);
  if (!prepared.ok) return error(prepared.status, prepared.message);

  const ip = clientIp(request);
  const limited = checkAiLimit(ip, "화면의 해설(엔진 값)을 참고하세요.");
  if (limited) return limited;

  try {
    const result = await runExplain(llm.model, prepared.job, {
      signal: AbortSignal.timeout(30_000),
      // 변형 문제 글은 조건을 옮겨 쓰는 일이라 생각 수준을 낮게, 나머지 설명은 이유를 따져야 해서 높게 둔다
      providerOptions: prepared.job.type === "problem" ? llm.providerOptions : llm.explainProviderOptions,
    });
    aiLimiter.record(ip, result.tokens);
    // 질문과 풀이 내용은 기록하지 않는다. 비용 추적용 토큰 수만 남긴다.
    console.log(
      JSON.stringify({ route: "explain", type: prepared.job.type, provider: llm.provider, model: llm.modelId, ok: result.ok, tokens: result.tokens }),
    );
    return result.ok ? Response.json({ text: result.text }) : error(502, result.message);
  } catch (e) {
    console.error(JSON.stringify({ route: "explain", error: e instanceof Error ? e.name : "unknown" }));
    return error(502, "AI가 응답하지 않았습니다. 잠시 뒤 다시 시도하거나 화면의 해설을 참고하세요.");
  }
}
