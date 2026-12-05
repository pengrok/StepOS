"use client";

import { useRef, useState } from "react";
import type { PagingTrace, ProblemSpec, SchedulingTrace } from "@/engine";
import { requestExplain } from "@/lib/aiClient";
import type { MistakeAnswer } from "@/lib/aiExplain";
import {
  checkPaging,
  checkScheduling,
  parseAnswerNumber,
  parseUserGantt,
  type CheckResult,
  type PagingInputColumn,
} from "@/lib/checkAnswer";
import { josa } from "@/lib/describe";
import { similarPaging, similarScheduling } from "@/lib/similar";
import { Btn, fmtNum } from "./ui";

type Props = {
  spec: ProblemSpec;
  trace: SchedulingTrace | PagingTrace;
  placement: "top" | "bottom"; // top: 정답을 보기 전에 먼저 넣음, bottom: 다 본 뒤 결과 아래
  revealed: boolean;
  onSubmitted: (focusStep: number | null) => void; // 진단 후 애니메이션을 보여 주고 틀린 단계로 옮긴다
  onSkip: () => void;
  onJump: (step: number) => void;
};

// 내 풀이 진단: 손으로 푼 결과를 넣으면 처음 틀린 단계와 원인을 보여 준다
export default function CheckAnswer({ spec, trace, placement, revealed, onSubmitted, onSkip, onJump }: Props) {
  const refs = spec.kind === "paging" ? spec.references : [];
  const frameCount = spec.kind === "paging" ? spec.frames : 0;
  const ids = spec.kind === "scheduling" ? spec.processes.map((p) => p.id) : [];

  const [text, setText] = useState("");
  const [avgW, setAvgW] = useState("");
  const [avgT, setAvgT] = useState("");
  const [cells, setCells] = useState<string[][]>(() => Array.from({ length: frameCount }, () => refs.map(() => "")));
  const [marks, setMarks] = useState<(boolean | null)[]>(() => refs.map(() => null));
  const [faults, setFaults] = useState("");
  const [result, setResult] = useState<CheckResult | null>(null);
  const [editing, setEditing] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<MistakeAnswer | null>(null); // AI 오답 설명에 보낼 풀이
  const [similar, setSimilar] = useState<string[]>([]); // 내 풀이와 같은 정답이 나오는 조건 (엔진 확인)
  const [ai, setAi] = useState<{ state: "idle" | "loading" } | { state: "done"; text: string } | { state: "error"; message: string }>({
    state: "idle",
  });
  const aiRun = useRef(0); // 답을 기다리는 사이 풀이를 다시 확인하면 늦게 온 답을 버린다

  const parsed = parseUserGantt(text, ids);
  const unit = spec.kind === "scheduling" ? "구간" : "참조";

  const submit = () => {
    let r: CheckResult;
    let answer: MistakeAnswer;
    let findSimilar: () => string[];
    if (spec.kind === "scheduling" && trace.kind === "scheduling") {
      if (!parsed.segments.length && !avgW.trim() && !avgT.trim()) return setError("간트 차트나 평균 시간 중 하나는 넣어 주세요.");
      if (parsed.unknown.length)
        return setError(`문제에 없는 이름이 있습니다: ${parsed.unknown.join(", ")}. 프로세스 이름(${ids.join(", ")})이나 '쉼'으로 적어 주세요.`);
      for (const [label, v] of [
        ["평균 대기 시간", avgW],
        ["평균 반환 시간", avgT],
      ])
        if (v.trim() && !parseAnswerNumber(v)) return setError(`${josa(label, "은", "는")} 6.5나 17/3처럼 숫자로 적어 주세요.`);
      const input = { segments: parsed.segments, avgWaiting: avgW, avgTurnaround: avgT };
      r = checkScheduling(spec, trace, input);
      answer = { kind: "scheduling", gantt: text, avgWaiting: avgW, avgTurnaround: avgT };
      findSimilar = () => similarScheduling(spec, input);
    } else if (spec.kind === "paging" && trace.kind === "paging") {
      if (cells.some((row) => row.some((v) => v.trim() !== "" && !/^\d+$/.test(v.trim()))))
        return setError("프레임 칸에는 페이지 번호(숫자)만 넣어 주세요.");
      if (faults.trim() && !/^\d+$/.test(faults.trim())) return setError("페이지 부재 횟수는 숫자로 적어 주세요.");
      const cols: PagingInputColumn[] = refs.map((_, c) => {
        const col = cells.map((row) => row[c].trim());
        return { frames: col.some((v) => v !== "") ? col.map((v) => (v === "" ? null : Number(v))) : null, hit: marks[c] };
      });
      r = checkPaging(spec, trace, cols, faults);
      if (r.compared === 0 && !r.mismatch && !r.numbers.length)
        return setError("결과 칸(부재·적중)이나 프레임, 부재 횟수 중 하나는 넣어 주세요.");
      answer = { kind: "paging", columns: cols, faults };
      findSimilar = () => similarPaging(spec, cols, faults);
    } else return;
    const wrong = r.mismatch !== null || r.numbers.some((n) => !n.ok);
    setError("");
    setResult(r);
    setSent(wrong ? answer : null);
    setSimilar(wrong ? findSimilar() : []);
    aiRun.current++;
    setAi({ state: "idle" });
    setEditing(false);
    setOpen(true);
    onSubmitted(r.mismatch ? r.mismatch.focusStep : null);
  };

  const askAi = async () => {
    if (!sent) return;
    const run = ++aiRun.current;
    setAi({ state: "loading" });
    const r = await requestExplain({ type: "mistake", spec, answer: sent });
    if (run !== aiRun.current) return;
    setAi(r.ok ? { state: "done", text: r.text } : { state: "error", message: r.message });
  };

  const form = (
    <div className="mt-4">
      {spec.kind === "scheduling" ? (
        <div>
          <label htmlFor={`gantt-${placement}`} className="font-bold">
            간트 차트
          </label>
          <p className="mt-1 text-sm text-pencil">
            구간마다 프로세스 이름과 끝 시각을 적습니다. 시각 없이 순서만 적어도 됩니다. CPU가 쉬는 구간은 &lsquo;쉼&rsquo;으로 적습니다.
          </p>
          <input
            id={`gantt-${placement}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            autoComplete="off"
            maxLength={1000}
            placeholder="예) P1 0-1, P2 1-5, P4 5-10   또는   P1 P2 P4"
            className="mt-2 w-full border border-pencil/40 bg-paper px-3 py-2"
          />
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="빠른 입력">
            {[...ids, "쉼"].map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setText((t) => `${t}${t && !/\s$/.test(t) ? " " : ""}${id} `)}
                className="border border-ink bg-surface px-2.5 py-1 text-sm font-medium hover:bg-marker/60"
              >
                {id}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setText((t) => t.trimEnd().replace(/\S+$/, ""))}
              className="px-2.5 py-1 text-sm text-pencil underline"
            >
              마지막 지우기
            </button>
          </div>
          {parsed.segments.length > 0 && (
            <div className="mt-3 text-sm">
              <span className="text-pencil">읽은 풀이: </span>
              <ol className="inline-flex flex-wrap items-center gap-1 align-middle">
                {parsed.segments.map((s, k) => (
                  <li key={k} className="border border-pencil/40 bg-paper px-2 py-0.5">
                    <b>{s.id ?? "쉼"}</b>
                    {s.end !== undefined && ` ${s.start ?? "?"}–${s.end}`}
                  </li>
                ))}
              </ol>
            </div>
          )}
          {parsed.unknown.length > 0 && <p className="mt-2 text-sm text-fault">알 수 없는 낱말: {parsed.unknown.join(", ")}</p>}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <NumberField label="평균 대기 시간 (선택)" value={avgW} onChange={setAvgW} placeholder="예) 6.5 또는 17/3" />
            <NumberField label="평균 반환 시간 (선택)" value={avgT} onChange={setAvgT} placeholder="예) 13" />
          </div>
        </div>
      ) : (
        <div>
          <p className="font-bold">프레임 표</p>
          <p className="mt-1 text-sm text-pencil">
            참조마다 처리한 뒤의 프레임과 결과를 적습니다. 결과 칸을 누르면 부재 → 적중 → 지움 순서로 바뀝니다. 결과 칸만 표시해도 됩니다.
          </p>
          <div className="mt-3 overflow-x-auto pb-1">
            <table className="w-max border-collapse text-center">
              <thead>
                <tr>
                  <th className="whitespace-nowrap px-2 py-1 text-left text-sm font-medium text-pencil">참조</th>
                  {refs.map((r, c) => (
                    <th key={c} className="w-10 px-0.5 py-1">
                      {r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cells.map((row, k) => (
                  <tr key={k}>
                    <th className="whitespace-nowrap px-2 py-1 text-left text-sm font-medium text-pencil">프레임 {k + 1}</th>
                    {row.map((v, c) => (
                      <td key={c} className="border border-ink p-0">
                        <input
                          aria-label={`${c + 1}번째 참조 뒤 프레임 ${k + 1}`}
                          value={v}
                          inputMode="numeric"
                          maxLength={3}
                          onChange={(e) =>
                            setCells((cs) => cs.map((r2, k2) => (k2 !== k ? r2 : r2.map((x, c2) => (c2 === c ? e.target.value : x)))))
                          }
                          className="h-9 w-10 bg-surface text-center"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th className="whitespace-nowrap px-2 py-1 text-left text-sm font-medium text-pencil">결과</th>
                  {marks.map((m, c) => (
                    <td key={c} className="px-0.5 pt-1">
                      <button
                        type="button"
                        aria-label={`${c + 1}번째 참조 결과: ${m === null ? "표시 안 함" : m ? "적중" : "부재"}`}
                        onClick={() => setMarks((ms) => ms.map((x, c2) => (c2 !== c ? x : x === null ? false : x === false ? true : null)))}
                        className={`h-9 w-10 border-2 text-xs font-bold ${
                          m === null ? "border-pencil/30 text-pencil" : m ? "border-hit bg-hit/10 text-hit" : "border-fault bg-fault/10 text-fault"
                        }`}
                      >
                        {m === null ? "·" : m ? "적중" : "부재"}
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-4 max-w-xs">
            <NumberField label="페이지 부재 횟수 (선택)" value={faults} onChange={setFaults} placeholder="예) 12" />
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-fault">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Btn primary onClick={submit}>
          내 풀이 확인하기
        </Btn>
        {placement === "top" && !revealed && <Btn onClick={onSkip}>건너뛰고 풀이 보기</Btn>}
      </div>
    </div>
  );

  const resultView = result && (
    <div role="status" className="mt-4 space-y-3">
      {result.mismatch ? (
        <div className="border-l-4 border-fault bg-paper p-4">
          <p className="text-lg font-bold text-fault">✗ {result.mismatch.title}</p>
          {result.compared > 0 && (
            <p className="mt-1 text-sm text-pencil">
              앞의 {result.compared}개 {josa(unit, "은", "는")} 맞았습니다.
            </p>
          )}
          <dl className="mt-3 grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-1">
            <dt className="text-pencil">정답</dt>
            <dd className="font-medium">{result.mismatch.expected}</dd>
            <dt className="text-pencil">내 풀이</dt>
            <dd className="font-medium">{result.mismatch.actual}</dd>
          </dl>
          {result.mismatch.lines.length > 0 && (
            <>
              <h3 className="mt-4 font-bold">왜 다른가</h3>
              <ul className="mt-1 space-y-1 leading-relaxed">
                {result.mismatch.lines.map((l, k) => (
                  <li key={k}>{l}</li>
                ))}
              </ul>
            </>
          )}
          <Btn className="mt-4" onClick={() => onJump(result.mismatch!.focusStep)}>
            이 단계 애니메이션 보기
          </Btn>
        </div>
      ) : result.compared > 0 ? (
        <p className="border-l-4 border-hit bg-paper p-4 text-lg font-bold text-hit">
          ✓ {result.compared}개 {josa(unit, "이", "가")} 모두 맞았습니다.
        </p>
      ) : null}
      {result.note && <p className="text-sm text-pencil">{result.note}</p>}
      {result.numbers.length > 0 && (
        <ul className="space-y-1">
          {result.numbers.map((n) => (
            <li key={n.label}>
              {n.label}: 내 답 {n.user} →{" "}
              {n.ok ? (
                <b className="text-hit">맞음</b>
              ) : (
                <>
                  <b className="text-fault">틀림</b>, 정답 {fmtNum(n.expected)}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {similar.length > 0 && (
        <p className="border-l-4 border-marker bg-paper p-3 font-medium">
          내 풀이는 다음 조건으로 푼 정답과 같습니다: {similar.join(", ")}. 문제의 알고리즘과 규칙을 다시 확인해 보세요.
        </p>
      )}
      {sent && (
        <div>
          {ai.state === "done" ? (
            <div className="animate-rise border-l-4 border-pencil/40 bg-paper p-4">
              <h3 className="font-bold">AI 설명</h3>
              <p className="mt-1 whitespace-pre-line leading-relaxed">{ai.text}</p>
              <p className="mt-2 text-xs text-pencil">AI 설명입니다. 정답과 처음 틀린 곳은 위의 엔진 진단을 기준으로 보세요.</p>
            </div>
          ) : (
            <Btn onClick={askAi} disabled={ai.state === "loading"}>
              {ai.state === "loading" ? "AI가 설명을 쓰는 중…" : "AI에게 틀린 이유 더 묻기"}
            </Btn>
          )}
          {ai.state === "error" && (
            <p role="alert" className="mt-2 text-sm text-fault">
              {ai.message}
            </p>
          )}
        </div>
      )}
      <button type="button" onClick={() => setEditing(true)} className="block text-sm underline">
        풀이 고치기
      </button>
    </div>
  );

  const body = editing || !result ? form : resultView;

  if (placement === "top" && !revealed)
    return (
      <section aria-labelledby="check-title" className="mt-6 border-2 border-ink bg-surface p-4 sm:p-6">
        <h2 id="check-title" className="text-xl font-bold">
          먼저 손으로 풀어 보세요
        </h2>
        <p className="mt-1 text-pencil">
          풀이를 넣으면 처음 틀린 단계를 찾고 이유를 알려 줍니다. 정답 애니메이션은 확인한 다음에 보입니다.
        </p>
        {body}
      </section>
    );

  return (
    <details
      open={open}
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
      className={`border-2 border-ink bg-surface p-4 sm:p-6 ${placement === "top" ? "mt-6" : "mt-10"}`}
    >
      <summary className="cursor-pointer text-lg font-bold">
        내 풀이 확인하기
        {result && !editing && (
          <span className={`ml-2 text-base ${result.mismatch ? "text-fault" : "text-hit"}`}>
            {result.mismatch ? "틀린 곳 있음" : result.compared > 0 ? "모두 맞음" : ""}
          </span>
        )}
      </summary>
      {body}
    </details>
  );
}

function NumberField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="block">
      <span className="text-sm text-pencil">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        className="mt-1 w-full border border-pencil/40 bg-paper px-3 py-2"
      />
    </label>
  );
}
