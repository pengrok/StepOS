// 배포된 사이트에서 AI 답변 5개를 받아 저장한다. 지시문을 바꾸기 전과 후를 같은 질문으로 비교하는 데 쓴다.
// 실행: node scripts/ai-compare.mjs <사이트 주소> <이름>
//   예) node scripts/ai-compare.mjs https://stepos.vercel.app before
// 결과: docs/ai-compare/<이름>.json (요청·응답 원본), docs/ai-compare/<이름>.md (읽기용)
// 실제 화면을 Playwright로 눌러서 묻고, 그때 /api/explain으로 나간 요청과 응답을 기록한다.
// 새 브라우저 창으로 시작하므로 브라우저에 저장된 예전 답을 다시 쓰지 않는다.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const [base = "https://stepos.vercel.app", name = "before"] = process.argv.slice(2);
const P = (id, arrival, burst) => ({ id, arrival, burst });

// step: 화면에서 "다음 단계"를 누르는 횟수 (= 엔진 단계 번호)
export const CASES = [
  {
    id: 1,
    title: "AI 설명 듣기: FIFO 8번째 참조(페이지 1 적중)",
    action: "walkthrough",
    spec: { kind: "paging", algorithm: "FIFO", frames: 3, references: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5] },
    step: 7,
  },
  {
    id: 2,
    title: "AI 설명 듣기: SJF 시각 7(가장 짧은 P3 선택)",
    action: "walkthrough",
    spec: { kind: "scheduling", algorithm: "SJF", processes: [P("P1", 0, 7), P("P2", 2, 4), P("P3", 4, 1), P("P4", 5, 4)] },
    step: 4,
  },
  {
    id: 3,
    title: "단계 질문: HRN 시각 13",
    action: "ask",
    spec: { kind: "scheduling", algorithm: "HRN", processes: [P("A", 0, 3), P("B", 2, 6), P("C", 4, 4), P("D", 6, 5), P("E", 8, 2)] },
    step: 7,
    question: "D가 먼저 도착했는데 왜 E가 먼저 실행돼요?",
  },
  {
    id: 4,
    title: "단계 질문: SRTF 시각 1(남은 시간 동점)",
    action: "ask",
    spec: { kind: "scheduling", algorithm: "SRTF", processes: [P("P1", 0, 4), P("P2", 1, 3)] },
    step: 1,
    question: "남은 시간이 같은데 왜 P2가 P1을 선점하지 않아요?",
  },
  {
    id: 5,
    title: "틀린 이유: RR 큐 삽입 순서를 반대로 적용한 풀이",
    action: "mistake",
    spec: { kind: "scheduling", algorithm: "RR", quantum: 2, processes: [P("P1", 0, 5), P("P2", 1, 3), P("P3", 2, 1), P("P4", 3, 2), P("P5", 4, 3)] },
    gantt: "P1 0-2, P2 2-4, P1 4-6, P3 6-7, P4 7-9, P2 9-10, P5 10-12, P1 12-13, P5 13-14",
  },
];

const url = (spec, mode) => `${base}/simulate?spec=${encodeURIComponent(JSON.stringify(spec))}&mode=${mode}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runCase(browser, c) {
  // 사례마다 새 창: 브라우저 저장(예전 답 캐시)이 없게 한다
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const started = Date.now();
  try {
    const waitAi = () => page.waitForResponse((r) => r.url().includes("/api/explain") && r.request().method() === "POST", { timeout: 60_000 });
    let responsePromise;
    if (c.action === "mistake") {
      await page.goto(url(c.spec, "check"), { waitUntil: "networkidle" });
      await page.getByPlaceholder(/P1 0-1, P2 1-5/).fill(c.gantt);
      await page.getByRole("button", { name: "내 풀이 확인하기" }).first().click();
      responsePromise = waitAi();
      await page.getByRole("button", { name: "AI에게 틀린 이유 더 묻기" }).click();
    } else {
      await page.goto(url(c.spec, "view"), { waitUntil: "networkidle" });
      for (let k = 0; k < c.step; k++) await page.getByRole("button", { name: "다음 단계" }).click();
      responsePromise = waitAi();
      if (c.action === "walkthrough") await page.getByRole("button", { name: "AI 설명 듣기" }).click();
      else {
        await page.locator("#ask").fill(c.question);
        await page.getByRole("button", { name: "묻기" }).click();
      }
    }
    const res = await responsePromise;
    const request = JSON.parse(res.request().postData() ?? "{}");
    const body = await res.json().catch(() => ({}));
    const screen = c.action === "mistake" ? null : await page.locator("main").innerText();
    return { ...c, ok: res.ok(), status: res.status(), request, answer: body.text ?? null, error: body.error ?? null, ms: Date.now() - started, viaScreen: true, sawOnScreen: screen ? !!body.text && screen.includes(body.text.slice(0, 30)) : null };
  } catch (e) {
    return { ...c, ok: false, error: `화면 조작 실패: ${e.message.split("\n")[0]}`, ms: Date.now() - started, viaScreen: true };
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {});
const results = [];
for (const c of CASES) {
  const r = await runCase(browser, c);
  console.log(`${c.id}. ${r.ok ? "받음" : `실패 (${r.error ?? r.status})`} ${(r.ms / 1000).toFixed(1)}초`);
  results.push(r);
  await sleep(5_000); // IP당 10분 10번 제한 안쪽, 무료 등급 분당 한도 고려
}
await browser.close();

mkdirSync("docs/ai-compare", { recursive: true });
const meta = { site: base, name, at: new Date().toISOString() };
writeFileSync(`docs/ai-compare/${name}.json`, JSON.stringify({ meta, results }, null, 2) + "\n");
const md = [
  `# AI 답변 기록: ${name}`,
  "",
  `사이트: ${base} · 시각: ${meta.at}`,
  "",
  "질문과 요청 원본은 같은 이름의 .json에 있습니다. 비교 기준은 docs/ai-prompts.md의 \"채점 기준\"을 따릅니다.",
  "",
  ...results.flatMap((r) => [
    `## ${r.id}. ${r.title}`,
    "",
    ...(r.question ? [`질문: ${r.question}`, ""] : []),
    ...(r.gantt ? [`학생 풀이: ${r.gantt}`, ""] : []),
    r.ok ? `> ${String(r.answer).replace(/\n/g, "\n> ")}` : `(답 없음: ${r.error ?? r.status})`,
    "",
    `걸린 시간 ${(r.ms / 1000).toFixed(1)}초`,
    "",
  ]),
].join("\n");
writeFileSync(`docs/ai-compare/${name}.md`, md);
console.log(`저장: docs/ai-compare/${name}.json, docs/ai-compare/${name}.md`);
