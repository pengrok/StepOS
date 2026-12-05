import type { ExplainRequest } from "./aiExplain";

// 브라우저에서 /api/explain을 부른다. 같은 요청의 답은 브라우저에 저장해 다시 쓴다 (기획서: 요청한 것만 만들고 저장해 재사용).

const PREFIX = "stepos:ai:v1:";
const INDEX = `${PREFIX}index`;
const MAX_ENTRIES = 100;

// 문자열 해시 (cyrb53). 저장 키를 짧게 만든다.
function hash(str: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 저장 없이 동작한다
function readCache(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeCache(key: string, text: string) {
  try {
    localStorage.setItem(key, text);
    const index = (JSON.parse(localStorage.getItem(INDEX) ?? "[]") as string[]).filter((k) => k !== key);
    index.push(key);
    for (const old of index.splice(0, Math.max(0, index.length - MAX_ENTRIES))) localStorage.removeItem(old);
    localStorage.setItem(INDEX, JSON.stringify(index));
  } catch {
    // 저장 실패는 무시한다 (다음에 다시 물으면 됨)
  }
}

export type AiReply = { ok: true; text: string; cached: boolean } | { ok: false; message: string };

// 같은 요청이 동시에 두 번 나가면(두 번 누름, 개발 모드의 effect 두 번 실행) 한 번만 부른다
const inflight = new Map<string, Promise<AiReply>>();

export function requestExplain(body: ExplainRequest): Promise<AiReply> {
  const key = PREFIX + hash(JSON.stringify(body));
  const saved = readCache(key);
  if (saved) return Promise.resolve({ ok: true, text: saved, cached: true });
  const running = inflight.get(key);
  if (running) return running;
  const p = send(key, body).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function send(key: string, body: ExplainRequest): Promise<AiReply> {
  try {
    const res = await fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.text !== "string")
      return { ok: false, message: typeof data.error === "string" ? data.error : "AI 설명을 쓸 수 없습니다. 화면의 해설을 참고하세요." };
    writeCache(key, data.text);
    return { ok: true, text: data.text, cached: false };
  } catch {
    return { ok: false, message: "AI 설명에 연결할 수 없습니다. 화면의 해설을 참고하세요." };
  }
}
