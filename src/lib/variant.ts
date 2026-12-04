import { ProblemSpecSchema, type ProblemSpec } from "./schema";

// 변형 문제: 풀던 문제의 알고리즘·규칙·개수는 그대로 두고 수치만 바꾼다. 정답은 엔진이 계산한다.
// 같은 seed면 같은 문제가 나온다 (테스트와 공유용).

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeVariant(spec: ProblemSpec, seed: number): ProblemSpec {
  const rand = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

  for (let attempt = 0; attempt < 20; attempt++) {
    let v: ProblemSpec;
    if (spec.kind === "scheduling") {
      const bursts = spec.processes.map((p) => p.burst);
      const lo = Math.max(1, Math.min(...bursts) - 2);
      const hi = Math.min(20, Math.max(...bursts, lo + 4) + 2);
      const allZero = spec.processes.every((p) => p.arrival === 0);
      let at = 0;
      const n = spec.processes.length;
      const priorities = shuffle(
        Array.from({ length: n }, (_, k) => k + 1),
        rand,
      );
      v = {
        ...spec,
        processes: spec.processes.map((p, k) => {
          if (!allZero && k > 0) at += int(0, 3);
          return {
            id: p.id,
            arrival: allZero ? 0 : at,
            burst: int(lo, hi),
            ...(p.priority !== undefined ? { priority: priorities[k] } : {}),
          };
        }),
      };
    } else {
      const pages = [...new Set(spec.references)].sort((a, b) => a - b);
      const refs: number[] = [];
      for (let k = 0; k < spec.references.length; k++) {
        // 최근에 쓴 페이지를 다시 쓰는 경우를 섞어 적중도 나오게 한다
        const recent = refs.slice(-4);
        refs.push(recent.length && rand() < 0.35 ? recent[int(0, recent.length - 1)] : pages[int(0, pages.length - 1)]);
      }
      v = { ...spec, references: refs };
    }
    v = ProblemSpecSchema.parse({ ...v, assumptions: spec.assumptions });
    if (JSON.stringify(v) !== JSON.stringify(spec)) return v;
  }
  return spec;
}

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
