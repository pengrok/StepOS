import type { ProblemSpec } from "@/lib/schema";
import AiProblemText from "./AiProblemText";
import { ALG_NAME } from "./ui";

// 지금 푸는 문제의 조건. 손으로 풀 때 보면서 쓴다. 변형 문제면 AI가 쓴 문제 글을 함께 보여 준다.
export default function ProblemCard({ spec, open, variant = false }: { spec: ProblemSpec; open: boolean; variant?: boolean }) {
  return (
    <details open={open} className="group mt-6 border-2 border-ink bg-surface p-4 sm:p-5">
      <summary className="cursor-pointer text-lg font-bold">
        문제 조건
        <span className="ml-2 text-base font-normal text-pencil">
          {ALG_NAME[spec.algorithm]}
          {spec.kind === "scheduling" && spec.algorithm === "RR" && `, 타임 퀀텀 ${spec.quantum}`}
          {spec.kind === "scheduling" ? `, 프로세스 ${spec.processes.length}개` : `, 프레임 ${spec.frames}개, 참조 ${spec.references.length}개`}
        </span>
      </summary>

      {variant && <AiProblemText spec={spec} />}

      {spec.kind === "scheduling" ? (
        <div className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
          <table className="border-2 border-ink text-center">
            <thead className="border-b-2 border-ink bg-paper">
              <tr>
                {["프로세스", "도착", "실행", ...(spec.algorithm === "PRIORITY" ? ["우선순위"] : [])].map((h) => (
                  <th key={h} className="px-3 py-1.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {spec.processes.map((p) => (
                <tr key={p.id} className="border-t border-grid">
                  <td className="px-3 py-1.5 font-bold">{p.id}</td>
                  <td className="px-3 py-1.5">{p.arrival}</td>
                  <td className="px-3 py-1.5">{p.burst}</td>
                  {spec.algorithm === "PRIORITY" && <td className="px-3 py-1.5">{p.priority}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="max-w-md space-y-1.5 text-sm leading-relaxed">
            <li>
              <span className="text-pencil">같은 시각에 도착하면:</span> {spec.rules.tieBreak === "id" ? "이름 순" : "입력한 순서"}
            </li>
            {spec.algorithm === "RR" && (
              <li>
                <span className="text-pencil">도착과 퀀텀 종료가 겹치면:</span>{" "}
                {spec.rules.rrArrivalFirst ? "새로 도착한 프로세스가 먼저 줄을 섬" : "퀀텀이 끝난 프로세스가 먼저 줄을 섬"}
              </li>
            )}
            {spec.algorithm === "PRIORITY" && (
              <li>
                <span className="text-pencil">우선순위:</span> 숫자가 {spec.rules.lowerIsHigher ? "작을수록" : "클수록"} 높음,{" "}
                {spec.rules.preemptive ? "선점형" : "비선점형"}
              </li>
            )}
            {spec.assumptions.length > 0 && (
              <li>
                <span className="text-pencil">적용한 가정:</span> {spec.assumptions.join(", ")}
              </li>
            )}
          </ul>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-sm text-pencil">참조열</p>
          <ol className="mt-1 flex flex-wrap gap-1.5" aria-label="참조열">
            {spec.references.map((r, k) => (
              <li key={k} className="min-w-9 border border-ink bg-paper px-2 py-1 text-center font-bold">
                {r}
              </li>
            ))}
          </ol>
          {spec.assumptions.length > 0 && <p className="mt-3 text-sm text-pencil">적용한 가정: {spec.assumptions.join(", ")}</p>}
        </div>
      )}
    </details>
  );
}
