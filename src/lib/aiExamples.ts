import type { ExplainRequest } from "./aiExplain";

// 좋은 답 예시 (few-shot). 사실은 aiExplain.ts의 renderExamples가 아래 요청으로 엔진을 돌려 만든다.
// 답은 운영체제 조교 역할 서브에이전트가 엔진 사실로 쓰고, 다른 서브에이전트가 사실과 대조해 검토했다 (12. 7.).
// 답의 숫자는 모두 그 예시의 사실 안에 있어야 한다 (aiPrompts.test.ts가 검사).
// 예시를 바꾸면 docs/ai-prompts.md의 "예시 고치기"를 따른다.

type Spec = Extract<ExplainRequest, { type: "problem" }>["spec"];
const P = (id: string, arrival: number, burst: number) => ({ id, arrival, burst });
const SRTF: Spec = { kind: "scheduling", algorithm: "SRTF", processes: [P("P1", 0, 8), P("P2", 1, 4), P("P3", 2, 9), P("P4", 3, 5)] };
const RR: Spec = {
  kind: "scheduling",
  algorithm: "RR",
  quantum: 2,
  processes: [P("P1", 0, 5), P("P2", 1, 3), P("P3", 2, 1), P("P4", 3, 2), P("P5", 4, 3)],
};
const HRN: Spec = { kind: "scheduling", algorithm: "HRN", processes: [P("A", 0, 10), P("B", 1, 4), P("C", 8, 1), P("D", 9, 2)] };
const LRU20: Spec = { kind: "paging", algorithm: "LRU", frames: 3, references: [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1] };
const LRU6: Spec = { kind: "paging", algorithm: "LRU", frames: 3, references: [1, 2, 3, 1, 4, 5] };

export type Example = { id: string; task: "step" | "walkthrough" | "mistake" | "problem"; request: ExplainRequest; answer: string };

export const EXAMPLES: Example[] = [
  // AI 설명 듣기
  { id: "W1", task: "walkthrough", request: { type: "walkthrough", spec: SRTF, step: 1 }, answer: "시각 1에 P2가 도착하자 실행 중이던 P1이 밀려나고 P2가 실행됩니다. 남은 시간을 비교하면 P2는 4, P1은 7이라서 P2가 더 짧습니다. SRTF는 새 프로세스가 도착할 때마다 실행 중인 프로세스와 남은 시간을 다시 비교하므로, 먼저 시작했다고 해서 끝까지 실행되지는 않습니다. 밀려난 P1은 준비 큐로 돌아가는데, 다음에 비교할 때도 처음 실행 시간 8이 아니라 1만큼 실행하고 남은 7을 쓴다는 점을 헷갈리기 쉽습니다." },
  { id: "W2", task: "walkthrough", request: { type: "walkthrough", spec: LRU20, step: 3 }, answer: "4번째 참조에서 페이지 2가 프레임에 없어서 부재이고, 페이지 7을 내보낸 자리인 프레임 1에 페이지 2가 들어갑니다. 프레임에 있던 페이지의 마지막 사용 시점은 페이지 7이 1번째, 페이지 0이 2번째, 페이지 1이 3번째 참조라서 페이지 7이 가장 오래전에 쓰였습니다. LRU는 최근에 쓴 페이지를 곧 다시 쓸 가능성이 높다고 보고, 가장 오랫동안 쓰지 않은 페이지를 내보냅니다. 아직 적중이 한 번도 없어서 지금은 들어온 순서와 마지막 사용 순서가 같아 FIFO로 풀어도 페이지 7을 내보내지만, 적중이 생기면 그 페이지의 마지막 사용 시점이 바뀌므로 그때부터 두 방식의 답이 갈라질 수 있습니다." },
  // 단계 질문
  {
    id: "S1",
    task: "step",
    request: { type: "step", spec: RR, step: 5, question: "왜 P4나 P5가 아니라 P1이 실행돼요?" },
    answer: "시각 5에 준비 큐 맨 앞에 있던 프로세스가 P1이라서 P4나 P5보다 먼저 실행됩니다. P1은 시각 2에 퀀텀을 다 쓰고 줄 맨 뒤로 다시 섰고, P4는 시각 3에, P5는 시각 4에 도착해서 둘 다 P1 뒤에 섰습니다. RR은 실행 시간이 아니라 준비 큐에 줄 선 순서를 따르므로, P4의 남은 시간 2가 P1의 남은 시간 3보다 짧아도 순서는 바뀌지 않습니다. 이미 한 번 실행한 P1이 맨 나중으로 밀릴 것 같지만, P1의 자리는 퀀텀을 마치고 시각 2에 다시 줄을 선 그 위치입니다. P1은 다음 단계인 시각 7까지 실행되고, P4는 지금 줄 맨 앞에서 기다립니다.",
  },
  {
    id: "S2",
    task: "step",
    request: { type: "step", spec: HRN, step: 4, question: "B는 C보다 실행 시간이 긴데 왜 B를 먼저 골라요?" },
    answer: "시각 10에 응답 비율을 계산하면 B가 3.25로 가장 커서 B를 먼저 고릅니다. C는 3, D는 1.50으로 B보다 작습니다. 실행 시간은 C가 1로 더 짧지만, B는 9만큼 기다렸고 C는 2만큼만 기다려서 B의 비율이 더 커졌습니다. HRN은 짧은 작업을 우대하면서도 기다린 시간을 함께 반영해서, 오래 기다린 작업이 짧은 작업에 계속 밀리는 일을 막습니다. 또 HRN은 비선점이라 B는 시각 14까지 다른 프로세스로 바뀌지 않고 실행되며, 응답 비율은 그다음 CPU가 빌 때 다시 계산합니다.",
  },
  {
    id: "S4",
    task: "step",
    request: { type: "step", spec: LRU20, step: 5, question: "페이지 0이 1보다 먼저 들어왔는데 왜 1을 내보내요?" },
    answer: "페이지 1을 내보낸 것은 세 페이지 가운데 마지막으로 쓰인 지 가장 오래된 페이지가 1이기 때문입니다. 마지막 사용 시점은 페이지 2가 4번째 참조, 페이지 0이 5번째 참조, 페이지 1이 3번째 참조입니다. 페이지 0은 먼저 들어오긴 했지만 바로 앞의 5번째 참조에서 적중해서 마지막 사용 시점이 새로 바뀌었습니다. LRU는 들어온 순서가 아니라 마지막으로 쓰인 순서를 보기 때문에, 적중이 한 번 생기면 FIFO와 다른 페이지를 내보낼 수 있습니다. 그래서 페이지 3은 페이지 1이 있던 프레임 3에 들어갑니다.",
  },
  // 오답 설명
  {
    id: "M1",
    task: "mistake",
    request: {
      type: "mistake",
      spec: SRTF,
      answer: { kind: "scheduling", gantt: "P1 0-8, P2 8-12, P4 12-17, P3 17-26", avgWaiting: "7.75", avgTurnaround: "" },
    },
    answer: "시각 1에 P2가 도착했을 때 P1을 멈추지 않고 시각 8까지 계속 실행한 곳에서 처음 달라졌으며, 이 풀이는 SJF(비선점)로 푼 정답과 처음부터 끝까지 같습니다. 그 순간 남은 시간은 P2가 4, P1이 7이므로 SRTF에서는 P1을 멈추고 바로 P2를 실행해야 합니다. SRTF는 선점형이라 새 프로세스가 도착할 때마다 남은 시간을 다시 비교하지만, SJF는 한번 시작한 프로세스를 끝까지 실행합니다. 이 차이 때문에 평균 대기 시간도 정답 6.5가 아니라 7.75가 나왔습니다. 다음에는 새 프로세스가 도착하는 시각마다 실행 중인 프로세스의 남은 시간과 비교했는지 먼저 확인하세요.",
  },
  {
    id: "M2",
    task: "mistake",
    request: {
      type: "mistake",
      spec: LRU6,
      answer: {
        kind: "paging",
        columns: [
          { frames: [1, null, null], hit: false },
          { frames: [1, 2, null], hit: false },
          { frames: [1, 2, 3], hit: false },
          { frames: [1, 2, 3], hit: true },
          { frames: [4, 2, 3], hit: false },
          { frames: [4, 5, 3], hit: false },
        ],
        faults: "5",
      },
    },
    answer: "5번째 참조인 페이지 4에서 페이지 1을 내보낸 것이 처음 달라진 부분이며, 이 풀이는 FIFO로 푼 정답과 처음부터 끝까지 같습니다. 페이지 1은 가장 먼저 들어왔지만 4번째 참조에서 적중해 마지막 사용 시점이 4번째 참조로 바뀌었고, 페이지 2는 2번째, 페이지 3은 3번째 참조 이후로 쓰이지 않았습니다. 그래서 LRU에서는 가장 오래전에 쓰인 페이지 2를 내보내야 하는데, 이 풀이는 적중한 페이지의 사용 시점을 고치지 않고 들어온 순서대로 내보냈습니다. 부재 횟수는 5회로 정답과 같지만 프레임 내용이 다르므로, 참조열이 길어지면 횟수도 달라질 수 있습니다. 다음에는 적중이 날 때마다 그 페이지의 마지막 사용 시점을 지금 참조로 바꿔 적었는지 먼저 확인하세요.",
  },
  // 변형 문제 글
  { id: "PT1", task: "problem", request: { type: "problem", spec: RR }, answer: "어느 시스템에 다음 프로세스들이 도착하며, 이 프로세스들을 RR(라운드 로빈) 방식으로 스케줄링한다.\nP1: 도착 0, 실행 5\nP2: 도착 1, 실행 3\nP3: 도착 2, 실행 1\nP4: 도착 3, 실행 2\nP5: 도착 4, 실행 3\n타임 퀀텀은 2이다.\n간트 차트를 그리고, 평균 대기 시간과 평균 반환 시간을 구하시오." },
];
