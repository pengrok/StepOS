# 스텝OS (StepOS)

스텝OS는 운영체제 문제를 한 단계씩 시뮬레이션하는 웹 앱입니다. CPU 스케줄링 6종(FCFS, SJF, SRTF, HRN, RR, 우선순위)과 페이지 교체 3종(FIFO, LRU, OPT)을 지원하고, 단계마다 무엇을 왜 골랐는지 보여 줍니다.

- 배포 주소: https://stepos.vercel.app (AI 기능 포함, 누구나 열 수 있음)
- 이전 미리보기: https://claude.ai/artifact/95GVQjSwwz5LX2S91ctDgX (12. 4. 이전 화면, AI 기능 없음)
- 진행 상황과 결정 기록: [docs/progress.md](docs/progress.md)
- 문제 조건·단계 기록 형식: [docs/data-format.md](docs/data-format.md)
- 사용자 테스트 진행 자료: [docs/user-test.md](docs/user-test.md)
- AI 지시문 고치기와 품질 평가: [docs/ai-prompts.md](docs/ai-prompts.md)

## 할 수 있는 일

| 기능 | 어디서 |
|---|---|
| 문제 조건 직접 입력, 연습문제 20개 불러오기 | 입력 화면 |
| 내 풀이 진단: 손으로 푼 간트 차트나 프레임 표를 넣으면 처음 틀린 단계와 이유를 보여 줌 | 입력 화면의 **내 풀이부터 확인하기** (기본 흐름) |
| 단계별 애니메이션: 간트 차트, 준비 큐, 남은 시간, 프레임 표. 재생 속도, 키보드 ← → | 시뮬레이션 화면 |
| 단계별 해설: 무엇이 왜 선택·교체됐는지 엔진 값으로 설명 | 시뮬레이션 화면 아래 |
| 먼저 예측하기: 다음 단계 결과를 먼저 고르고 확인 | 시뮬레이션 화면의 **먼저 예측하기** |
| 알고리즘 비교: 평균 대기·반환·응답 시간, 페이지 부재 횟수, 프레임 수별 부재(벨레이디의 모순) | 마지막 단계 |
| 변형 문제: 알고리즘·개수·규칙은 그대로 두고 수치만 바꾼 새 문제. 수치는 코드가, 정답은 엔진이 정하고 AI가 문제 글을 씀 | 화면 맨 아래 **수치만 바꾼 비슷한 문제 풀기** |
| AI 문제 해석(글·사진 → 조건 표) | 입력 화면의 **AI로 조건 채우기** |
| AI 설명 듣기: 지금 보는 단계에서 무슨 일이 왜 일어났는지 AI가 풀어서 설명 | 시뮬레이션 화면 오른쪽 **AI 설명 듣기** |
| AI 질문 답변: 지금 보는 단계에 대해 묻고 답을 받음 | 시뮬레이션 화면 오른쪽 질문창 |
| AI 오답 원인 설명: 진단 결과를 받아 어떤 규칙을 잘못 적용했는지 설명 | 내 풀이 진단 결과의 **AI에게 틀린 이유 더 묻기** |

AI 기능은 API 키를 넣어야 켜집니다(아래 참고). 키가 없으면 "아직 설정되지 않았습니다"라는 안내만 나오고, 엔진 값으로 만든 해설과 진단 설명은 그대로 동작합니다.

내 풀이가 다른 알고리즘이나 다른 규칙 옵션으로 푼 정답과 같으면, 진단 결과에 "내 풀이는 다음 조건으로 푼 정답과 같습니다: SJF(비선점) 알고리즘"처럼 알려 줍니다. 엔진으로 확인하므로 AI 없이도 나옵니다.

## 실행하기

준비물: Node.js 20.9 이상

1. 의존 패키지를 설치합니다.

   ```bash
   npm install
   ```

2. 개발 서버를 실행합니다.

   ```bash
   npm run dev
   ```

3. 브라우저에서 `http://localhost:3000`을 엽니다. 입력 화면에 SRTF 예제가 들어 있습니다.
4. **풀이 바로 보기**를 누릅니다. 간트 차트가 시각 0부터 그려지면 정상입니다.
5. 입력 화면으로 돌아가 **내 풀이부터 확인하기**를 누르고 `P1 P2 P1`을 넣어 확인합니다. "시각 5에 실행되는 프로세스가 다릅니다"가 나오면 정상입니다.

## AI 기능 켜기

AI는 다섯 곳에 씁니다. 정답 계산은 모두 엔진이 하고, AI는 엔진이 계산한 값만 근거로 옮기거나 설명합니다.

- **AI로 조건 채우기**: 문제 글이나 사진을 읽어 오른쪽 조건 표를 채웁니다.
- **AI 설명 듣기**: 서버가 엔진으로 지금 단계를 다시 계산해 AI에게 사실로 주고, 처음 배우는 학생에게 말하듯 3~5문장으로 설명을 받습니다.
- **질문창**: 지금 보는 단계에 대해 물으면, 서버가 엔진으로 그 단계를 다시 계산해 AI에게 사실로 주고 답을 받습니다.
- **AI에게 틀린 이유 더 묻기**: 서버가 내 풀이를 다시 진단하고, 처음 틀린 곳·정답·원인을 AI에게 주어 설명을 받습니다. 틀린 곳이 없으면 AI를 부르지 않습니다.
- **변형 문제 글**: 코드가 무작위로 정한 수치를 AI에게 주고 시험 문제처럼 글을 쓰게 합니다. 서버가 글에 모든 프로세스의 도착·실행 시간(우선순위), 타임 퀀텀, 프레임 수, 참조열이 그대로 들어갔는지 확인하고, 빠졌으면 한 번 다시 쓰게 합니다. 그래도 빠지면 글을 보여 주지 않고 조건 표로 풀게 합니다.

같은 질문의 답은 브라우저에 저장해 두고 다시 쓰므로, 같은 걸 또 물어도 사용량이 늘지 않습니다.

기본 모델은 `gemini-3.6-flash`입니다. 무료 등급으로 쓸 수 있고, 사진 읽기와 정해진 형식 출력, 한국어를 모두 지원합니다. 생각(thinking) 수준은 조건 옮기기(AI로 조건 채우기, 변형 문제 글)에는 low, 이유를 따지는 설명(AI 설명 듣기, 질문창, 틀린 이유)에는 medium으로 둡니다. AI에게 주는 지시문의 구조, 고치는 법, 품질 평가(`npm run ai:eval`)는 [docs/ai-prompts.md](docs/ai-prompts.md)를 봅니다. 이 모델이 12초 안에 답하지 않거나 오류(무료 사용량 초과 등)를 내면 `gemini-3.5-flash-lite`(무료)로 같은 요청을 다시 보냅니다. 12. 5. 시험에서 `gemini-3.6-flash`는 네 번에 한 번꼴로 20초 넘게 멈췄고, 짧은 시간에 여러 번 부르면 무료 사용량 초과가 났습니다. 예비 모델은 `LLM_FALLBACK_MODEL`로 바꾸거나 `none`으로 끕니다. 무료 등급은 하루 요청 수가 정해져 있고(AI Studio에서 확인), 보낸 내용을 구글이 제품 개선에 쓸 수 있습니다. 사용자 테스트 참가자에게 개인 정보가 담긴 사진은 올리지 말라고 안내합니다.

준비물: Google AI Studio(Gemini) 또는 OpenAI 플랫폼(GPT)의 API 키

1. 설정 파일을 복사합니다.

   ```bash
   cp .env.example .env.local
   ```

2. `.env.local`에 쓰는 쪽의 키를 하나 넣습니다. 예를 들어 Gemini를 쓰면 `GOOGLE_GENERATIVE_AI_API_KEY=` 뒤에 키를 붙입니다. `.env.local`은 git에 올라가지 않습니다. 키를 코드나 채팅에 붙여 넣지 않습니다.
3. 개발 서버를 다시 실행합니다(`npm run dev`).
4. 문제 글을 넣고 **AI로 조건 채우기**를 누릅니다. "AI가 오른쪽 조건 표를 채웠습니다"라는 안내와 함께 표가 채워지면 정상입니다.

AI가 채운 조건은 항상 오른쪽 표에서 확인하고 고친 뒤 실행합니다. 정답 계산은 AI가 아니라 엔진이 합니다.

Vercel에 배포할 때는 같은 이름의 환경변수를 Vercel 프로젝트 설정에 넣습니다(아래 "Vercel에 배포하기"). 미리보기 링크(claude.ai 페이지)에서는 외부 API를 부를 수 없어서 AI 기능이 동작하지 않습니다.

사용량 제한: 모든 AI 기능이 한도를 함께 씁니다. 접속 주소(IP)마다 10분에 10번, 하루 전체 토큰 20만 개까지 AI를 부릅니다. `gemini-3.6-flash` 유료 요금으로 따져도 하루 최대 1달러 안쪽입니다. 값은 `.env.local`의 `AI_`로 시작하는 항목에서 바꿉니다. 로그인이 없어서 IP 기준이고, 서버 인스턴스마다 따로 셉니다.

## 테스트 돌리기

API 키 없이 돌아갑니다.

| 테스트 파일 | 확인하는 것 |
|---|---|
| `src/engine/engine.test.ts` | Silberschatz·Stallings 교재 예제의 평균 대기·반환 시간, 페이지 부재 횟수 |
| `src/lib/practice.test.ts` | 연습문제 20개: 손으로 계산한 답과 엔진 결과가 같은지 (정확도 점검) |
| `src/lib/checkAnswer.test.ts` | 내 풀이 입력 해석, 처음 틀린 단계와 원인 설명 |
| `src/lib/tools.test.ts` | 알고리즘 비교, 먼저 예측하기 문제, 변형 문제 |
| `src/lib/explain.test.ts` | 단계별 해설 문장이 엔진 값과 맞는지 |
| `src/lib/parseProblem.test.ts` | AI 문제 해석: 가짜 모델로 형식 검증, 재요청, 거절, 사용량 제한 |
| `src/lib/aiExplain.test.ts` | AI 설명 듣기·질문 답변·오답 설명·변형 문제 글: 요청 검증, AI에게 주는 엔진 사실, 문제 글에 빠진 조건 찾기, 가짜 모델 호출, 내 풀이와 같은 정답이 나오는 조건 |
| `src/lib/llm.test.ts` | 모델 설정, 첫 모델이 늦거나 실패하면 예비 모델로 다시 묻기 |

```bash
npm test
```

모두 통과하면 마지막에 다음 줄이 나옵니다.

```text
      Tests  117 passed (117)
```

연습문제 테스트가 실패하면 엔진과 손 계산 답 중 어느 쪽이 틀렸는지 먼저 확인합니다. 답을 엔진 결과에 맞춰 고치지 않습니다.

엔진(`src/engine/`)을 고친 뒤에는 이 테스트가 통과하는지 확인합니다. 배포 전에는 `npm run build`도 실행합니다.

## Vercel에 배포하기

API 키가 없어도 배포할 수 있습니다. AI 버튼만 "아직 설정되지 않았습니다"로 나오고 나머지 기능은 모두 동작합니다.

### 지금 쓰는 방법: 이 폴더에서 바로 배포 (CLI)

https://stepos.vercel.app 은 Vercel 계정 `fkrlssh`(팀 `promp2`, 프로젝트 `stepos`)에서 CLI로 배포했습니다. GitHub 저장소 주인이 아니어서 자동 배포 연결은 하지 않았습니다. **코드를 고친 뒤에는 직접 다시 배포해야 사이트에 반영됩니다.**

1. 로컬에서 테스트와 빌드를 확인합니다.

   ```bash
   npm test
   npm run build
   ```

2. 운영 배포를 합니다. 처음 한 번은 `npx vercel login`으로 로그인합니다.

   ```bash
   npx vercel deploy --prod
   ```

3. 끝에 `Aliased https://stepos.vercel.app`이 나오면 정상입니다.

- 올리지 않을 파일은 `.vercelignore`에 있습니다. `.env.local`(API 키)은 올라가지 않습니다.
- API 키는 Vercel 프로젝트의 환경변수 `GOOGLE_GENERATIVE_AI_API_KEY`(Production, 값 숨김)에 넣어 두었습니다. 키를 바꾸면 `npx vercel env rm GOOGLE_GENERATIVE_AI_API_KEY production`으로 지우고 `npx vercel env add GOOGLE_GENERATIVE_AI_API_KEY production`으로 다시 넣은 뒤 다시 배포합니다.
- `npx vercel link`를 하면 CLI가 `.env.local`에 `VERCEL_OIDC_TOKEN` 줄을 덧붙입니다. git과 배포에서 모두 빠지므로 그대로 두어도 됩니다.

### 다른 방법: GitHub 저장소 연결 (저장소 주인 계정)

GitHub에 올릴 때마다 자동으로 배포되게 하려면 저장소 주인(`pengrok`) 계정의 Vercel에서 다음처럼 합니다.

준비물: GitHub 계정(이 저장소가 올라가 있어야 함), Vercel 계정

1. 배포 전에 로컬에서 빌드가 되는지 확인합니다.

   ```bash
   npm test
   npm run build
   ```

2. [vercel.com/new](https://vercel.com/new)에서 GitHub 저장소 `StepOS`를 가져옵니다(Import). 프레임워크는 Next.js로 자동 인식되고, 설정은 바꾸지 않아도 됩니다.
3. 배포할 브랜치를 정합니다. Vercel은 GitHub 기본 브랜치(main)를 운영 배포로 씁니다. 작업 브랜치를 main에 합친 뒤 배포합니다.
4. **Deploy**를 누릅니다. 완료되면 `https://<프로젝트 이름>.vercel.app` 주소가 나옵니다. 그 주소에서 연습문제를 하나 불러와 **풀이 바로 보기**가 동작하면 정상입니다.
5. AI를 켤 때는 Vercel 프로젝트의 Settings → Environment Variables에 `.env.example`과 같은 이름으로 키를 넣고 다시 배포합니다.

## 미리보기 다시 올리기

미리보기는 입력 화면과 시뮬레이션 화면을 HTML 파일 하나로 묶은 복사본입니다. 화면이나 엔진을 고쳐도 자동으로 바뀌지 않습니다.

1. HTML 파일을 만듭니다.

   ```bash
   npm run preview -- stepos-preview.html
   ```

   성공하면 `stepos-preview.html (484 KB)`처럼 파일 이름과 크기가 나옵니다.

2. Claude에게 이 파일을 위 미리보기 링크에 다시 올려 달라고 요청합니다. 같은 링크가 새 내용으로 바뀝니다.

## 규칙 옵션 바꾸기

수업마다 다른 규칙은 입력 화면의 체크박스로 바꿉니다. 문제에 규칙이 없을 때 쓰는 기본값은 다음과 같습니다.

| 규칙 옵션 | 기본값 | 필드 |
|---|---|---|
| 동시 도착 순서 | 입력한 순서 | `tieBreak: "input"` |
| RR 큐 삽입 순서 | 새로 도착한 프로세스를 퀀텀이 끝난 프로세스보다 앞에 | `rrArrivalFirst: true` |
| 우선순위 숫자 방향 | 숫자가 작을수록 높음 | `lowerIsHigher: true` |
| 우선순위 선점 | 비선점 | `preemptive: false` |

기본값을 바꾸려면 `src/lib/schema.ts`의 `SchedulingRulesSchema`를 고칩니다.

## 폴더 구조

- `src/engine/`: 시뮬레이션 엔진. React와 LLM에 의존하지 않는 TypeScript 코드이며, 앱의 정답 기준입니다.
  - `scheduling.ts`: CPU 스케줄링 6종
  - `paging.ts`: 페이지 교체 3종
  - `diagnose.ts`: 내 풀이와 엔진 결과를 비교해 처음 어긋난 단계를 찾음
  - `engine.test.ts`: 교재 예제 테스트
- `src/lib/schema.ts`: 문제 조건 형식(zod). AI 해석 결과와 직접 입력을 모두 이 형식으로 검증합니다.
- `src/lib/describe.ts`: 단계 기록을 한 줄로 옮긴 요약 문장
- `src/lib/explain.ts`: 시뮬레이션 화면 아래의 단계별 해설(무슨 일이 있었나, 왜 그렇게 되나, 준비 큐 순서, 다음 단계). 엔진 값만으로 문장을 만듭니다.
- `src/lib/checkAnswer.ts`: 내 풀이 진단. 학생이 넣은 간트 차트·프레임 표를 읽고, 처음 틀린 곳의 원인을 엔진 값으로 설명합니다.
- `src/lib/compare.ts`: 알고리즘 비교
- `src/lib/predict.ts`: 먼저 예측하기 문제
- `src/lib/variant.ts`: 수치만 바꾼 변형 문제
- `src/lib/practice.ts`: 연습문제 20개와 손으로 계산한 답
- `src/app/page.tsx`: 입력 화면
- `src/app/simulate/`: 시뮬레이션 화면. `?mode=check`면 내 풀이를 먼저 받고, `?mode=view`면 바로 보여 줍니다.
  - `Simulator.tsx`: 애니메이션, 단계 이동, 먼저 예측하기
  - `CheckAnswer.tsx`: 내 풀이 입력과 진단 결과
  - `Compare.tsx`: 알고리즘 비교 표
  - `ProblemCard.tsx`: 문제 조건
  - `AskAi.tsx`: AI 설명 듣기와 질문창
  - `AiProblemText.tsx`: 변형 문제의 AI 문제 글 (`&variant=1`일 때)
- `src/lib/similar.ts`: 내 풀이가 다른 알고리즘·규칙 옵션으로 푼 정답과 같은지 엔진으로 확인
- `src/lib/parseProblem.ts`: AI 문제 해석. AI 출력을 문제 조건 형식으로 검증하고, 실패하면 한 번 다시 요청합니다.
- `src/lib/aiExplain.ts`: AI 설명 듣기, 질문 답변, 오답 원인 설명, 변형 문제 글. 요청을 검증하고 엔진을 다시 돌려 AI에게 줄 사실을 만듭니다.
- `src/lib/aiClient.ts`: 브라우저에서 `/api/explain`을 부르고 답을 브라우저에 저장해 재사용
- `src/lib/llm.ts`: AI 공급사(Gemini, GPT)와 모델 선택, 예비 모델로 다시 묻기
- `src/lib/rateLimit.ts`, `src/lib/aiGuard.ts`: AI 사용량 제한 (모든 AI 경로가 함께 씀)
- `src/app/api/parse/route.ts`: AI 문제 해석 서버 경로. API 키는 서버에만 있습니다.
- `src/app/api/explain/route.ts`: AI 설명·질문 답변·오답 원인 설명·변형 문제 글 서버 경로
- `preview/`: 미리보기 HTML 빌드 스크립트
