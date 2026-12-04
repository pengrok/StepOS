"use client";

import { useMemo, useState } from "react";
import { comparePaging, compareScheduling } from "@/lib/compare";
import type { PagingSpec, ProblemSpec, SchedulingSpec } from "@/lib/schema";
import { ALG_NAME, fmtNum } from "./ui";

// 같은 문제에 알고리즘만 바꿔 적용한 결과 비교. 가장 좋은 값에 형광펜을 칠한다.
export default function Compare({ spec, onOpen }: { spec: ProblemSpec; onOpen: (s: ProblemSpec) => void }) {
  return (
    <section aria-labelledby="compare-title" className="mt-10">
      <h2 id="compare-title" className="text-xl font-bold">
        알고리즘 비교
      </h2>
      {spec.kind === "scheduling" ? <SchedCompare spec={spec} onOpen={onOpen} /> : <PagingCompare spec={spec} onOpen={onOpen} />}
    </section>
  );
}

const th = "px-3 py-2 font-bold";
const td = (best: boolean) => `px-3 py-2 ${best ? "bg-marker font-bold" : ""}`;

function OpenButton({ current, onClick }: { current: boolean; onClick: () => void }) {
  return current ? (
    <span className="text-sm text-pencil">지금 문제</span>
  ) : (
    <button type="button" onClick={onClick} className="text-sm underline">
      한 단계씩 보기
    </button>
  );
}

function SchedCompare({ spec, onOpen }: { spec: SchedulingSpec; onOpen: (s: ProblemSpec) => void }) {
  const [q, setQ] = useState(spec.quantum ?? 2);
  const rows = useMemo(() => compareScheduling(spec, q), [spec, q]);
  const ok = rows.flatMap((r) => ("avgWaiting" in r ? [r] : []));
  const best = {
    avgWaiting: Math.min(...ok.map((r) => r.avgWaiting)),
    avgTurnaround: Math.min(...ok.map((r) => r.avgTurnaround)),
    avgResponse: Math.min(...ok.map((r) => r.avgResponse)),
  };

  return (
    <>
      <p className="mt-2 text-pencil">같은 프로세스에 알고리즘만 바꿔 적용한 결과입니다. 값이 작을수록 좋고, 가장 작은 값에 형광펜을 칠했습니다.</p>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span>라운드 로빈 타임 퀀텀</span>
        <input
          type="number"
          min={1}
          max={1000}
          value={q}
          onChange={(e) => setQ(Math.max(1, Math.min(1000, Math.floor(Number(e.target.value)) || 1)))}
          className="w-16 border border-pencil/40 bg-paper px-2 py-1"
        />
        {spec.quantum === undefined && <span className="text-pencil">문제에 퀀텀이 없어서 2로 정했습니다. 바꿀 수 있습니다.</span>}
      </label>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[36rem] border-2 border-ink bg-surface text-left">
          <thead className="border-b-2 border-ink">
            <tr>
              <th className={th}>알고리즘</th>
              <th className={th}>평균 대기</th>
              <th className={th}>평균 반환</th>
              <th className={th}>평균 응답</th>
              <th className={th}>
                <span className="sr-only">보기</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const current = r.algorithm === spec.algorithm && (r.algorithm !== "RR" || q === spec.quantum);
              return (
                <tr key={r.algorithm} className={`border-t border-grid ${current ? "outline-2 -outline-offset-2 outline-ink" : ""}`}>
                  <th scope="row" className="px-3 py-2 text-left font-bold">
                    {ALG_NAME[r.algorithm]}
                    {r.algorithm === "RR" && <span className="font-normal text-pencil"> (퀀텀 {q})</span>}
                  </th>
                  {"avgWaiting" in r ? (
                    <>
                      <td className={td(r.avgWaiting === best.avgWaiting)}>{fmtNum(r.avgWaiting)}</td>
                      <td className={td(r.avgTurnaround === best.avgTurnaround)}>{fmtNum(r.avgTurnaround)}</td>
                      <td className={td(r.avgResponse === best.avgResponse)}>{fmtNum(r.avgResponse)}</td>
                      <td className="px-3 py-2">
                        <OpenButton current={current} onClick={() => onOpen(r.spec)} />
                      </td>
                    </>
                  ) : (
                    <td colSpan={4} className="px-3 py-2 text-pencil">
                      {r.unavailable}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-pencil">
        SRTF는 평균 대기 시간이 가장 짧아지지만 실행 시간을 미리 알아야 하고, 긴 작업이 오래 밀릴 수 있습니다. HRN은 기다린 시간을 반영해 이 문제를
        줄입니다.
      </p>
    </>
  );
}

function PagingCompare({ spec, onOpen }: { spec: PagingSpec; onOpen: (s: ProblemSpec) => void }) {
  const { rows, byFrames, belady } = useMemo(() => comparePaging(spec), [spec]);
  const n = spec.references.length;
  const min = Math.min(...rows.map((r) => r.faults));

  return (
    <>
      <p className="mt-2 text-pencil">
        같은 참조열과 프레임 {spec.frames}개에 알고리즘만 바꿔 적용한 결과입니다. 부재가 가장 적은 값에 형광펜을 칠했습니다.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[30rem] border-2 border-ink bg-surface text-left">
          <thead className="border-b-2 border-ink">
            <tr>
              <th className={th}>알고리즘</th>
              <th className={th}>페이지 부재</th>
              <th className={th}>적중</th>
              <th className={th}>부재율</th>
              <th className={th}>
                <span className="sr-only">보기</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const current = r.algorithm === spec.algorithm;
              return (
                <tr key={r.algorithm} className={`border-t border-grid ${current ? "outline-2 -outline-offset-2 outline-ink" : ""}`}>
                  <th scope="row" className="px-3 py-2 text-left font-bold">
                    {ALG_NAME[r.algorithm]}
                  </th>
                  <td className={td(r.faults === min)}>{r.faults}회</td>
                  <td className="px-3 py-2">{r.hits}회</td>
                  <td className="px-3 py-2">{Math.round((r.faults / n) * 100)}%</td>
                  <td className="px-3 py-2">
                    <OpenButton current={current} onClick={() => onOpen(r.spec)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h3 className="mt-6 font-bold">프레임 수를 바꾸면</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="border-2 border-ink bg-surface text-center">
          <thead className="border-b-2 border-ink">
            <tr>
              <th className={th}>프레임</th>
              <th className={th}>FIFO</th>
              <th className={th}>LRU</th>
              <th className={th}>OPT</th>
            </tr>
          </thead>
          <tbody>
            {byFrames.map((r) => {
              const up = belady.some((b) => b.to === r.frames);
              return (
                <tr key={r.frames} className={`border-t border-grid ${r.frames === spec.frames ? "bg-marker/40 font-bold" : ""}`}>
                  <th scope="row" className="px-3 py-1.5">
                    {r.frames}개
                  </th>
                  <td className={`px-3 py-1.5 ${up ? "font-bold text-fault" : ""}`}>
                    {r.faults.FIFO}
                    {up && " ↑"}
                  </td>
                  <td className="px-3 py-1.5">{r.faults.LRU}</td>
                  <td className="px-3 py-1.5">{r.faults.OPT}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {belady.length > 0 ? (
        <p className="mt-3 max-w-3xl leading-relaxed">
          FIFO는 프레임을 {belady[0].from}개에서 {belady[0].to}개로 늘렸는데 페이지 부재가 오히려 늘었습니다(
          {byFrames[belady[0].from - 1].faults.FIFO}회 → {byFrames[belady[0].to - 1].faults.FIFO}회). 이것을 <b>벨레이디의 모순</b>이라고
          합니다. LRU와 OPT에서는 일어나지 않습니다.
        </p>
      ) : (
        <p className="mt-3 text-sm text-pencil">프레임을 늘리면 부재가 줄거나 같습니다. 이 참조열에서는 벨레이디의 모순이 나타나지 않습니다.</p>
      )}
    </>
  );
}
