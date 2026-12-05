# 문제 조건과 단계 기록 형식

이 문서는 엔진에 넣는 **문제 조건**(`ProblemSpec`)과 엔진이 돌려주는 **단계 기록**(`Trace`)의 형식을 설명합니다. AI 문제 해석, 단계 설명, 화면 구현이 모두 이 형식을 기준으로 합니다.

- 형식 정의: `src/lib/schema.ts` (zod 스키마)
- 단계 기록 타입: `src/engine/types.ts`
- 엔진 호출: `simulate(spec)` (`src/engine/index.ts`)

## AI 문제 해석 응답

`POST /api/parse`(multipart: `text`, `image`)는 성공하면 `{ spec, notes }`를 돌려줍니다. `spec`은 아래 문제 조건 형식이고, `spec.assumptions`에 문제에 없어서 기본값을 쓴 규칙이 들어 있습니다. `notes`는 AI가 확실하지 않았던 점입니다. 실패하면 `{ error }`와 함께 400(입력 없음), 413(너무 큼), 415(사진 형식), 422(해석 실패), 429(사용량 초과), 502(AI 응답 없음), 503(키 없음)을 돌려줍니다.

## 문제 조건 검증하기

AI가 만든 문제 조건이든 직접 입력한 조건이든, 엔진에 넣기 전에 `ProblemSpecSchema`로 검증합니다. 빠진 규칙 옵션에는 이때 기본값이 채워집니다.

```ts
import { ProblemSpecSchema } from "@/lib/schema";
import { simulate } from "@/engine";

const result = ProblemSpecSchema.safeParse(input);
if (!result.success) {
  // result.error.issues[i].message: "RR에는 타임 퀀텀이 필요합니다" 등
} else {
  const trace = simulate(result.data);
}
```

## CPU 스케줄링 문제 조건

```json
{
  "kind": "scheduling",
  "algorithm": "RR",
  "quantum": 4,
  "processes": [
    { "id": "P1", "arrival": 0, "burst": 24 },
    { "id": "P2", "arrival": 0, "burst": 3 },
    { "id": "P3", "arrival": 0, "burst": 3 }
  ],
  "rules": { "rrArrivalFirst": true },
  "assumptions": ["동시 도착 시 입력 순서대로 처리"]
}
```

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| `kind` | `"scheduling"` | 예 | 문제 종류 |
| `algorithm` | `FCFS` `SJF` `SRTF` `HRN` `RR` `PRIORITY` | 예 | SJF는 비선점, SRTF는 선점 |
| `processes` | 배열 (1~26개) | 예 | 아래 프로세스 필드 |
| `quantum` | 정수 ≥ 1 | RR이면 예 | 타임 퀀텀 |
| `rules` | 객체 | 아니요 | 규칙 옵션. 빠진 값은 기본값 |
| `assumptions` | 문자열 배열 | 아니요 | 문제에 없어서 적용한 가정. 화면에 그대로 표시 |

프로세스 필드:

| 필드 | 타입 | 설명 |
|---|---|---|
| `id` | 문자열 | 프로세스 이름. 중복 불가 |
| `arrival` | 정수 ≥ 0 | 도착 시각 |
| `burst` | 정수 ≥ 1 | 실행 시간 |
| `priority` | 정수 | `PRIORITY`일 때 필수 |

규칙 옵션(`rules`):

| 필드 | 기본값 | 설명 |
|---|---|---|
| `tieBreak` | `"input"` | 비교값이 같을 때 순서. `"input"`은 입력 순서, `"id"`는 이름 순 |
| `rrArrivalFirst` | `true` | RR에서 같은 시각에 도착한 프로세스를 퀀텀이 끝난 프로세스보다 큐 앞에 넣음 |
| `lowerIsHigher` | `true` | 우선순위 숫자가 작을수록 높음 |
| `preemptive` | `false` | 우선순위 스케줄링의 선점 여부 |

## 페이지 교체 문제 조건

```json
{
  "kind": "paging",
  "algorithm": "LRU",
  "frames": 3,
  "references": [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1]
}
```

| 필드 | 타입 | 설명 |
|---|---|---|
| `kind` | `"paging"` | 문제 종류 |
| `algorithm` | `FIFO` `LRU` `OPT` | 교체 알고리즘 |
| `frames` | 정수 1~10 | 프레임 수 |
| `references` | 정수 배열 (1~100개) | 참조열 |
| `assumptions` | 문자열 배열 | 적용한 가정 |

## 단계 기록 읽기

`simulate()`는 단계 배열 `steps`와 결과 지표를 돌려줍니다. 화면은 `steps[i]` 하나를 한 단계로 보여 줍니다.

### CPU 스케줄링 (`SchedulingTrace`)

| 필드 | 설명 |
|---|---|
| `steps` | 이벤트가 있는 시각마다 하나 |
| `gantt` | 간트 구간 `{ id, start, end }`. `id`가 `null`이면 CPU가 쉼 |
| `processes` | 프로세스별 완료·반환·대기·응답 시간 |
| `avgWaiting`, `avgTurnaround`, `avgResponse` | 평균값 |

단계(`SchedStep`) 하나에는 다음 값이 들어 있습니다.

| 필드 | 설명 |
|---|---|
| `time` | 시각 |
| `events` | 그 시각에 일어난 일. 순서는 완료·퀀텀 만료 → 도착 → 선점 → 선택 |
| `running` | 이 시각부터 실행되는 프로세스 |
| `readyQueue` | 준비 큐 (실행 중인 프로세스 제외, 앞이 먼저) |
| `remaining` | 프로세스별 남은 실행 시간 |

이벤트 종류: `arrive`(도착), `dispatch`(선택), `preempt`(선점, `cause`가 `"quantum"` 또는 `"better"`), `complete`(완료), `idle`(CPU 쉼)

### 페이지 교체 (`PagingTrace`)

참조 하나가 단계 하나입니다.

| 필드 | 설명 |
|---|---|
| `index` | 참조열 위치 (0부터) |
| `page` | 참조한 페이지 |
| `hit` | 적중 여부 |
| `slot` | 적중하거나 적재된 프레임 번호 (0부터) |
| `victim` | 교체되어 나간 페이지. 없으면 `null` |
| `frames` | 처리 후 프레임 상태 |
| `reason` | 교체가 일어났을 때만 있음 |

## 선택 이유(`reason`)로 설명 만들기

선택(`dispatch`), 비교에 의한 선점(`preempt`), 페이지 교체에는 `reason`이 붙습니다.

```json
{
  "rule": "응답 비율 (대기 시간 + 실행 시간) / 실행 시간이 가장 큰 프로세스",
  "metric": "responseRatio",
  "candidates": [
    { "id": "D", "value": 2.4 },
    { "id": "E", "value": 3.5 }
  ],
  "chosen": "E"
}
```

| `metric` | 비교한 값 | 고르는 쪽 |
|---|---|---|
| `queueOrder` | 준비 큐 위치 | 맨 앞 (FCFS, RR) |
| `burst` | 실행 시간 | 가장 작은 값 (SJF) |
| `remaining` | 남은 시간 | 가장 작은 값 (SRTF) |
| `responseRatio` | 응답 비율 | 가장 큰 값 (HRN) |
| `priority` | 우선순위 숫자 | `lowerIsHigher`에 따름 |
| `loadedAt` | 적재된 참조 위치 | 가장 먼저 (FIFO) |
| `lastUsed` | 마지막 사용 위치 | 가장 오래전 (LRU) |
| `nextUse` | 다음 사용 위치. `null`이면 다시 안 쓰임 | 가장 늦게 (OPT) |

LLM 설명은 반드시 `reason`의 값만 근거로 씁니다. 숫자를 새로 계산하거나 지어내지 않습니다. 화면의 수치는 항상 엔진 값을 그대로 표시합니다. LLM이 없을 때 쓰는 기본 문장은 `src/lib/describe.ts`가 만듭니다.

## 내 풀이 진단하기

`diagnoseScheduling(trace, user)`와 `diagnosePaging(trace, user)`는 학생 풀이와 엔진 결과를 비교해서 처음 어긋난 위치를 돌려줍니다. 모두 같으면 `null`을 돌려줍니다.

- 스케줄링: 간트 구간 배열 `[{ id, start?, end? }]`을 비교합니다. 시각을 생략하면 실행 순서만 비교합니다.
- 페이지 교체: 참조마다 `{ frames?, hit? }`를 비교합니다. 프레임 상태는 칸 순서와 관계없이 비교합니다.

화면은 `src/lib/checkAnswer.ts`를 거쳐 이 함수를 부릅니다.

| 함수 | 하는 일 |
|---|---|
| `parseUserGantt(text, ids)` | 학생이 적은 간트 차트 글을 구간 배열로 바꿈 |
| `checkScheduling(spec, trace, { segments, avgWaiting?, avgTurnaround? })` | 처음 틀린 구간, 원인 설명, 평균 시간 정답 여부 |
| `checkPaging(spec, trace, columns, faults?)` | 처음 틀린 참조, 원인 설명, 부재 횟수 정답 여부 |

간트 차트 글은 다음 형식을 모두 받습니다. 프로세스 이름 뒤에 오는 숫자 중 마지막 값을 그 구간의 끝 시각으로 봅니다. 같은 프로세스가 이어지면 한 구간으로 합칩니다.

| 형식 | 예 |
|---|---|
| 순서만 | `P1 P2 P4 P1 P3` |
| 구간 | `P1 0-1, P2 1-5` 또는 `P1(0-1) P2(1-5)` |
| 경계 시각 | `0 P1 1 P2 5` |
| CPU 쉼 | `쉼 2 P1 6` (`idle`, `-`도 받음) |

학생이 CPU 쉼을 적지 않았으면 정답에서도 쉼 구간을 빼고 비교합니다. 평균 시간은 `6.5`, `17/3`처럼 적고, 소수로 적었으면 그 자릿수에서 반올림한 값이 같으면 맞다고 봅니다.

진단 결과(`CheckResult.mismatch`)에는 `title`, `expected`(정답), `actual`(내 풀이), `lines`(원인), `focusStep`(애니메이션에서 보여 줄 단계)이 들어 있습니다. AI 오답 원인 설명은 이 값을 받아 덧붙입니다. 브라우저가 보낸 진단 결과는 쓰지 않고, 서버가 학생 풀이(간트 차트 글이나 프레임 표)를 받아 엔진으로 다시 진단합니다.

## AI 설명 요청 (`POST /api/explain`)

JSON으로 보냅니다. `spec`은 위의 문제 조건 형식이고, 서버가 `ProblemSpecSchema`로 검증한 뒤 엔진을 다시 돌립니다.

| `type` | 나머지 필드 | 용도 |
|---|---|---|
| `walkthrough` | `step`(단계 번호, 0부터) | 지금 보는 단계 설명 (**AI 설명 듣기**) |
| `step` | `step`(단계 번호, 0부터), `question`(300자 이하) | 지금 보는 단계에 대한 질문 |
| `problem` | 없음 | 변형 문제의 문제 글. 정답은 주지 않고, 서버가 모든 조건이 글에 들어갔는지 확인한 뒤 보냄 |
| `mistake` | `answer`: 스케줄링은 `{ kind: "scheduling", gantt, avgWaiting, avgTurnaround }`, 페이지 교체는 `{ kind: "paging", columns, faults }` | 내 풀이가 틀린 이유 |

응답은 `{ text }`(AI 답) 또는 `{ error }`(안내 문장)입니다. `step`·`walkthrough`에는 그 단계까지 화면에 보이는 값만 사실로 줍니다. `columns`는 참조마다 `{ frames: (number | null)[] | null, hit: boolean | null }`입니다.
