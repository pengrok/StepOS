import { ProblemSpecSchema, type ProblemSpec } from "./schema";

// 연습문제 20개. 정확도 점검, 사용자 테스트, 데모에 쓴다.
// answer는 엔진과 별도로 손으로 계산한 값이다 (교재에 답이 실린 문제는 출처를 적음).
// practice.test.ts가 엔진 결과와 대조한다. 둘이 다르면 어느 쪽이 틀렸는지 확인한다.

export type PracticeAnswer = {
  gantt?: string; // "P1 0-5, P2 5-8" 형식. CPU 쉼은 "쉼"
  avgWaiting?: number;
  avgTurnaround?: number;
  faults?: number;
};

export type PracticeProblem = {
  id: string;
  title: string;
  text: string; // 문제 글 (AI 문제 해석에 그대로 넣는 글)
  spec: ProblemSpec; // 문제 글에서 읽어야 하는 조건
  answer: PracticeAnswer;
  source?: string;
};

type Raw = Omit<PracticeProblem, "spec"> & { spec: unknown };

const RAW: Raw[] = [
  {
    id: "s01",
    title: "FCFS: 도착 시간이 다른 4개",
    text: `다음 프로세스를 FCFS(선입선처리) 방식으로 스케줄링할 때 간트 차트를 그리고 평균 대기 시간과 평균 반환 시간을 구하시오.
프로세스  도착 시간  실행 시간
P1        0          5
P2        1          3
P3        2          8
P4        3          6`,
    spec: {
      kind: "scheduling",
      algorithm: "FCFS",
      processes: [
        { id: "P1", arrival: 0, burst: 5 },
        { id: "P2", arrival: 1, burst: 3 },
        { id: "P3", arrival: 2, burst: 8 },
        { id: "P4", arrival: 3, burst: 6 },
      ],
    },
    answer: { gantt: "P1 0-5, P2 5-8, P3 8-16, P4 16-22", avgWaiting: 23 / 4, avgTurnaround: 45 / 4 },
  },
  {
    id: "s02",
    title: "SJF(비선점): 도착 시간이 다른 4개",
    text: `다음 프로세스를 비선점 SJF 방식으로 스케줄링할 때 평균 대기 시간을 구하시오.
P1: 도착 0, 실행 7
P2: 도착 2, 실행 4
P3: 도착 4, 실행 1
P4: 도착 5, 실행 4`,
    spec: {
      kind: "scheduling",
      algorithm: "SJF",
      processes: [
        { id: "P1", arrival: 0, burst: 7 },
        { id: "P2", arrival: 2, burst: 4 },
        { id: "P3", arrival: 4, burst: 1 },
        { id: "P4", arrival: 5, burst: 4 },
      ],
    },
    answer: { gantt: "P1 0-7, P3 7-8, P2 8-12, P4 12-16", avgWaiting: 4, avgTurnaround: 8 },
    source: "Silberschatz 운영체제 SJF 예제",
  },
  {
    id: "s03",
    title: "SRTF(선점 SJF): 선점이 세 번 일어나는 문제",
    text: `다음 프로세스를 SRTF(선점형 SJF) 방식으로 스케줄링할 때 간트 차트와 평균 대기 시간을 구하시오.
P1: 도착 0, 실행 7
P2: 도착 2, 실행 4
P3: 도착 4, 실행 1
P4: 도착 5, 실행 4`,
    spec: {
      kind: "scheduling",
      algorithm: "SRTF",
      processes: [
        { id: "P1", arrival: 0, burst: 7 },
        { id: "P2", arrival: 2, burst: 4 },
        { id: "P3", arrival: 4, burst: 1 },
        { id: "P4", arrival: 5, burst: 4 },
      ],
    },
    answer: { gantt: "P1 0-2, P2 2-4, P3 4-5, P2 5-7, P4 7-11, P1 11-16", avgWaiting: 3, avgTurnaround: 7 },
    source: "Silberschatz 운영체제 SRTF 예제",
  },
  {
    id: "s04",
    title: "HRN: 응답 비율 계산",
    text: `다음 작업을 HRN(Highest Response-ratio Next) 방식으로 스케줄링할 때 실행 순서와 평균 반환 시간을 구하시오.
작업  도착  실행
P1    0     8
P2    1     4
P3    2     9
P4    3     5`,
    spec: {
      kind: "scheduling",
      algorithm: "HRN",
      processes: [
        { id: "P1", arrival: 0, burst: 8 },
        { id: "P2", arrival: 1, burst: 4 },
        { id: "P3", arrival: 2, burst: 9 },
        { id: "P4", arrival: 3, burst: 5 },
      ],
    },
    answer: { gantt: "P1 0-8, P2 8-12, P4 12-17, P3 17-26", avgWaiting: 31 / 4, avgTurnaround: 57 / 4 },
  },
  {
    id: "s05",
    title: "RR(퀀텀 2): 프로세스 5개",
    text: `타임 퀀텀이 2인 라운드 로빈(RR) 스케줄링에서 평균 대기 시간과 평균 반환 시간을 구하시오. 같은 시각에 새 프로세스 도착과 퀀텀 종료가 겹치면 새로 도착한 프로세스를 먼저 준비 큐에 넣는다.
P1: 도착 0, 실행 5
P2: 도착 1, 실행 3
P3: 도착 2, 실행 1
P4: 도착 3, 실행 2
P5: 도착 4, 실행 3`,
    spec: {
      kind: "scheduling",
      algorithm: "RR",
      quantum: 2,
      processes: [
        { id: "P1", arrival: 0, burst: 5 },
        { id: "P2", arrival: 1, burst: 3 },
        { id: "P3", arrival: 2, burst: 1 },
        { id: "P4", arrival: 3, burst: 2 },
        { id: "P5", arrival: 4, burst: 3 },
      ],
      rules: { rrArrivalFirst: true },
    },
    answer: {
      gantt: "P1 0-2, P2 2-4, P3 4-5, P1 5-7, P4 7-9, P5 9-11, P2 11-12, P1 12-13, P5 13-14",
      avgWaiting: 29 / 5,
      avgTurnaround: 43 / 5,
    },
  },
  {
    id: "s06",
    title: "RR(퀀텀 3): 도착과 퀀텀 종료가 겹침, 새 도착 먼저",
    text: `타임 퀀텀이 3인 RR 스케줄링에서 간트 차트와 평균 대기 시간을 구하시오. 같은 시각에 도착한 프로세스와 퀀텀이 끝난 프로세스가 있으면 새로 도착한 프로세스를 먼저 큐에 넣는다.
P1: 도착 0, 실행 8
P2: 도착 1, 실행 5
P3: 도착 3, 실행 2
P4: 도착 4, 실행 6`,
    spec: {
      kind: "scheduling",
      algorithm: "RR",
      quantum: 3,
      processes: [
        { id: "P1", arrival: 0, burst: 8 },
        { id: "P2", arrival: 1, burst: 5 },
        { id: "P3", arrival: 3, burst: 2 },
        { id: "P4", arrival: 4, burst: 6 },
      ],
      rules: { rrArrivalFirst: true },
    },
    answer: {
      gantt: "P1 0-3, P2 3-6, P3 6-8, P1 8-11, P4 11-14, P2 14-16, P1 16-18, P4 18-21",
      avgWaiting: 34 / 4,
      avgTurnaround: 55 / 4,
    },
  },
  {
    id: "s07",
    title: "RR(퀀텀 3): 도착과 퀀텀 종료가 겹침, 퀀텀 끝난 쪽 먼저",
    text: `타임 퀀텀이 3인 RR 스케줄링에서 간트 차트와 평균 대기 시간을 구하시오. 같은 시각에 도착한 프로세스와 퀀텀이 끝난 프로세스가 있으면 퀀텀이 끝난 프로세스를 먼저 큐에 넣는다.
P1: 도착 0, 실행 8
P2: 도착 1, 실행 5
P3: 도착 3, 실행 2
P4: 도착 4, 실행 6`,
    spec: {
      kind: "scheduling",
      algorithm: "RR",
      quantum: 3,
      processes: [
        { id: "P1", arrival: 0, burst: 8 },
        { id: "P2", arrival: 1, burst: 5 },
        { id: "P3", arrival: 3, burst: 2 },
        { id: "P4", arrival: 4, burst: 6 },
      ],
      rules: { rrArrivalFirst: false },
    },
    answer: {
      gantt: "P1 0-3, P2 3-6, P1 6-9, P3 9-11, P4 11-14, P2 14-16, P1 16-18, P4 18-21",
      avgWaiting: 37 / 4,
      avgTurnaround: 58 / 4,
    },
  },
  {
    id: "s08",
    title: "우선순위(비선점): 숫자가 작을수록 높음",
    text: `비선점 우선순위 스케줄링에서 평균 대기 시간을 구하시오. 우선순위는 숫자가 작을수록 높다.
프로세스  도착  실행  우선순위
P1        0     4     3
P2        1     3     1
P3        2     5     4
P4        3     2     2`,
    spec: {
      kind: "scheduling",
      algorithm: "PRIORITY",
      processes: [
        { id: "P1", arrival: 0, burst: 4, priority: 3 },
        { id: "P2", arrival: 1, burst: 3, priority: 1 },
        { id: "P3", arrival: 2, burst: 5, priority: 4 },
        { id: "P4", arrival: 3, burst: 2, priority: 2 },
      ],
      rules: { lowerIsHigher: true, preemptive: false },
    },
    answer: { gantt: "P1 0-4, P2 4-7, P4 7-9, P3 9-14", avgWaiting: 14 / 4, avgTurnaround: 28 / 4 },
  },
  {
    id: "s09",
    title: "우선순위(선점): 숫자가 작을수록 높음",
    text: `선점형 우선순위 스케줄링에서 간트 차트와 평균 대기 시간을 구하시오. 우선순위는 숫자가 작을수록 높다.
프로세스  도착  실행  우선순위
P1        0     4     3
P2        1     3     1
P3        2     5     4
P4        3     2     2`,
    spec: {
      kind: "scheduling",
      algorithm: "PRIORITY",
      processes: [
        { id: "P1", arrival: 0, burst: 4, priority: 3 },
        { id: "P2", arrival: 1, burst: 3, priority: 1 },
        { id: "P3", arrival: 2, burst: 5, priority: 4 },
        { id: "P4", arrival: 3, burst: 2, priority: 2 },
      ],
      rules: { lowerIsHigher: true, preemptive: true },
    },
    answer: { gantt: "P1 0-1, P2 1-4, P4 4-6, P1 6-9, P3 9-14", avgWaiting: 13 / 4, avgTurnaround: 27 / 4 },
  },
  {
    id: "s10",
    title: "우선순위(비선점): 숫자가 클수록 높음",
    text: `모든 프로세스가 시각 0에 도착한다. 비선점 우선순위 스케줄링에서 평균 대기 시간과 평균 반환 시간을 구하시오. 우선순위는 숫자가 클수록 높다.
P1: 실행 3, 우선순위 2
P2: 실행 5, 우선순위 4
P3: 실행 2, 우선순위 1
P4: 실행 4, 우선순위 3`,
    spec: {
      kind: "scheduling",
      algorithm: "PRIORITY",
      processes: [
        { id: "P1", arrival: 0, burst: 3, priority: 2 },
        { id: "P2", arrival: 0, burst: 5, priority: 4 },
        { id: "P3", arrival: 0, burst: 2, priority: 1 },
        { id: "P4", arrival: 0, burst: 4, priority: 3 },
      ],
      rules: { lowerIsHigher: false, preemptive: false },
    },
    answer: { gantt: "P2 0-5, P4 5-9, P1 9-12, P3 12-14", avgWaiting: 26 / 4, avgTurnaround: 40 / 4 },
  },
  {
    id: "s11",
    title: "SJF(비선점): CPU가 쉬는 구간이 있음",
    text: `다음 프로세스를 비선점 SJF로 스케줄링할 때 간트 차트를 그리고 평균 대기 시간을 구하시오. CPU가 쉬는 구간도 표시하시오.
P1: 도착 2, 실행 4
P2: 도착 3, 실행 2
P3: 도착 10, 실행 3
P4: 도착 11, 실행 1`,
    spec: {
      kind: "scheduling",
      algorithm: "SJF",
      processes: [
        { id: "P1", arrival: 2, burst: 4 },
        { id: "P2", arrival: 3, burst: 2 },
        { id: "P3", arrival: 10, burst: 3 },
        { id: "P4", arrival: 11, burst: 1 },
      ],
    },
    answer: { gantt: "쉼 0-2, P1 2-6, P2 6-8, 쉼 8-10, P3 10-13, P4 13-14", avgWaiting: 5 / 4, avgTurnaround: 15 / 4 },
  },
  {
    id: "s12",
    title: "FCFS: 동시 도착은 이름 순",
    text: `FCFS 스케줄링에서 평균 대기 시간을 구하시오. 같은 시각에 도착한 프로세스는 프로세스 번호가 작은 것부터 처리한다.
P3: 도착 0, 실행 4
P1: 도착 0, 실행 3
P2: 도착 2, 실행 2`,
    spec: {
      kind: "scheduling",
      algorithm: "FCFS",
      processes: [
        { id: "P3", arrival: 0, burst: 4 },
        { id: "P1", arrival: 0, burst: 3 },
        { id: "P2", arrival: 2, burst: 2 },
      ],
      rules: { tieBreak: "id" },
    },
    answer: { gantt: "P1 0-3, P3 3-7, P2 7-9", avgWaiting: 8 / 3, avgTurnaround: 17 / 3 },
  },
  {
    id: "s13",
    title: "SRTF: 남은 시간이 같으면 선점하지 않음",
    text: `SRTF 스케줄링에서 간트 차트와 평균 대기 시간을 구하시오. 새로 도착한 프로세스의 실행 시간이 실행 중인 프로세스의 남은 시간과 같으면 선점하지 않는다.
P1: 도착 0, 실행 7
P2: 도착 2, 실행 5
P3: 도착 4, 실행 3`,
    spec: {
      kind: "scheduling",
      algorithm: "SRTF",
      processes: [
        { id: "P1", arrival: 0, burst: 7 },
        { id: "P2", arrival: 2, burst: 5 },
        { id: "P3", arrival: 4, burst: 3 },
      ],
    },
    answer: { gantt: "P1 0-7, P3 7-10, P2 10-15", avgWaiting: 11 / 3, avgTurnaround: 26 / 3 },
  },
  {
    id: "p01",
    title: "FIFO 프레임 3개: 벨레이디의 모순 (1)",
    text: `페이지 프레임이 3개일 때 다음 참조열을 FIFO로 처리하면 페이지 부재가 몇 번 일어나는가?
참조열: 1 2 3 4 1 2 5 1 2 3 4 5`,
    spec: { kind: "paging", algorithm: "FIFO", frames: 3, references: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5] },
    answer: { faults: 9 },
    source: "Belady 참조열",
  },
  {
    id: "p02",
    title: "FIFO 프레임 4개: 벨레이디의 모순 (2)",
    text: `페이지 프레임이 4개일 때 다음 참조열을 FIFO로 처리하면 페이지 부재가 몇 번 일어나는가?
참조열: 1 2 3 4 1 2 5 1 2 3 4 5`,
    spec: { kind: "paging", algorithm: "FIFO", frames: 4, references: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5] },
    answer: { faults: 10 },
    source: "Belady 참조열",
  },
  {
    id: "p03",
    title: "LRU 프레임 4개",
    text: `프레임 4개, LRU 페이지 교체를 사용할 때 다음 참조열의 페이지 부재 횟수를 구하시오.
1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5`,
    spec: { kind: "paging", algorithm: "LRU", frames: 4, references: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5] },
    answer: { faults: 8 },
  },
  {
    id: "p04",
    title: "OPT 프레임 3개",
    text: `프레임이 3개일 때 최적(OPT) 페이지 교체 알고리즘을 적용하면 다음 참조열에서 페이지 부재는 몇 번인가?
1 2 3 4 1 2 5 1 2 3 4 5`,
    spec: { kind: "paging", algorithm: "OPT", frames: 3, references: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5] },
    answer: { faults: 7 },
  },
  {
    id: "p05",
    title: "LRU 프레임 3개: 참조 20개",
    text: `3개의 페이지 프레임을 가진 시스템에서 LRU 교체 기법을 쓸 때, 다음 참조열에 대한 페이지 부재 횟수를 구하시오.
1 2 3 2 1 5 2 1 6 2 5 6 3 1 3 6 1 2 4 3`,
    spec: {
      kind: "paging",
      algorithm: "LRU",
      frames: 3,
      references: [1, 2, 3, 2, 1, 5, 2, 1, 6, 2, 5, 6, 3, 1, 3, 6, 1, 2, 4, 3],
    },
    answer: { faults: 11 },
  },
  {
    id: "p06",
    title: "FIFO 프레임 3개: 참조 12개",
    text: `프레임 3개, FIFO 페이지 교체에서 다음 참조열의 페이지 부재 횟수를 구하시오.
2 3 2 1 5 2 4 5 3 2 5 2`,
    spec: { kind: "paging", algorithm: "FIFO", frames: 3, references: [2, 3, 2, 1, 5, 2, 4, 5, 3, 2, 5, 2] },
    answer: { faults: 9 },
  },
  {
    id: "p07",
    title: "OPT 프레임 3개: 참조 12개",
    text: `프레임 3개, OPT 페이지 교체에서 다음 참조열의 페이지 부재 횟수를 구하시오.
2 3 2 1 5 2 4 5 3 2 5 2`,
    spec: { kind: "paging", algorithm: "OPT", frames: 3, references: [2, 3, 2, 1, 5, 2, 4, 5, 3, 2, 5, 2] },
    answer: { faults: 6 },
  },
];

export const PRACTICE: PracticeProblem[] = RAW.map((p) => ({ ...p, spec: ProblemSpecSchema.parse(p.spec) }));

// 간트 구간을 연습문제 답과 같은 글 형식으로 바꾼다
export const ganttText = (g: { id: string | null; start: number; end: number }[]) =>
  g.map((s) => `${s.id ?? "쉼"} ${s.start}-${s.end}`).join(", ");
