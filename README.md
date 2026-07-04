# JLPT 현지화 스튜디오 🇰🇷 → 🇯🇵

한글 대본을 입력하면 **일본어로 번역·현지화**하고, **어울리는 일본어 제목을 추천**해 주는 웹 앱입니다.
단순 직역이 아니라 선택한 **JLPT 레벨(N5~N1)** 의 어휘·문법 범위에 맞춰 자연스럽게 현지화합니다.

Anthropic Claude API(`claude-opus-4-8`)를 사용합니다.

## 주요 기능

- **JLPT 기준 번역·현지화** — N5(입문)~N1(상급) 중 선택한 레벨의 난이도로 일본어 대본 생성
  - 일본어 결과 + 후리가나 병기 + 역번역(검수용) + 현지화 노트 + 핵심 어휘표
- **제목 추천** — 대본의 주제·감정을 반영해 서로 다른 스타일의 일본어 제목을 3~10개 제안
  - 각 제목마다 읽는 법, 한국어 뜻, 스타일 태그, 추천 이유 제공

## 실행 방법

**준비물**: Node.js 20 이상, Anthropic API 키 (<https://console.anthropic.com>).

```bash
# 1. 의존성 설치
npm install

# 2. API 키 설정 — .env 파일 생성 (권장)
cp .env.example .env
#   .env 파일을 열어 ANTHROPIC_API_KEY=sk-ant-... 를 실제 키로 채웁니다.
#   (server.js가 .env를 자동으로 읽습니다. 별도 export 불필요)

# 3. 서버 실행
npm start
```

실행하면 터미널에 `✅ ANTHROPIC_API_KEY 감지됨` 과 접속 주소가 표시됩니다.
브라우저에서 <http://localhost:3000> 접속 → 대본을 붙여넣고 JLPT 레벨을 골라 사용하세요.

> `.env` 대신 환경변수로 직접 넣어도 됩니다: `export ANTHROPIC_API_KEY=sk-ant-...`
> 포트 변경: `.env`에 `PORT=4000` 추가(또는 `PORT=4000 npm start`).
> 코드 수정 시 자동 재시작: `npm run dev`

**문제 해결**
- `⚠️ ANTHROPIC_API_KEY가 없습니다` → `.env`에 키가 있는지, 파일이 프로젝트 루트에 있는지 확인.
- `인증 실패` → 키 값이 올바른지(따옴표·공백 없이) 확인.
- 포트 사용 중 → `.env`의 `PORT`를 다른 번호로 변경.

## API

| 메서드 | 경로 | 설명 |
|--------|------|------|
| `POST` | `/api/translate` | `{ script, level }` → 현지화 결과 |
| `POST` | `/api/titles` | `{ script, level?, count? }` → 제목 추천 |
| `GET`  | `/api/levels` | JLPT 레벨 목록 |

### 예시

```bash
curl -X POST http://localhost:3000/api/translate \
  -H "Content-Type: application/json" \
  -d '{"script":"안녕하세요, 오늘은 날씨가 정말 좋네요.","level":"N4"}'
```

## 기술 스택

- **백엔드**: Node.js + Express, [`@anthropic-ai/sdk`](https://www.npmjs.com/package/@anthropic-ai/sdk)
- **모델**: `claude-opus-4-8` (adaptive thinking + structured outputs로 JSON 응답 보장)
- **프론트엔드**: 순수 HTML/CSS/JS (빌드 불필요)

## 구조

```
├── server.js        # Express 서버 + API 엔드포인트
├── jlpt.js          # JLPT 레벨별 가이드라인
└── public/
    ├── index.html   # UI
    ├── style.css
    └── app.js       # 프론트엔드 로직
```

## Claude Code 스킬

이 저장소에는 현지화·제목 추천 로직을 재사용할 수 있는 Claude Code 스킬이 포함돼 있습니다
(`.claude/skills/jlpt-localize/`). "이 대본 JLPT N3로 일본어 현지화해줘", "일본어 제목 추천해줘"
같은 요청 시 자동으로 활용되며, JLPT 레벨(N5~N1) 가이드라인과 API 구현 패턴을 담고 있습니다.

