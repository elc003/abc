# API 구현 레퍼런스 (Claude API로 앱/스크립트 만들기)

이 스킬의 로직을 프로그램으로 구현할 때의 패턴. 모델은 `claude-opus-4-8`, **structured outputs**로 JSON을 강제한다.
모델 ID·API 세부·SDK 사용법은 `claude-api` 스킬을 기준으로 삼는다. 아래는 이 저장소의 동작하는 구현(`server.js`)에서 추출한 요지.

## 공통

- `thinking: { type: "adaptive" }` 사용.
- `output_config: { format: { type: "json_schema", schema: <아래 스키마> } }` 로 응답 형식 고정.
- 모든 스키마 오브젝트는 `additionalProperties: false` + 모든 필드를 `required`에 나열(strict json_schema 요건).
- 응답 파싱: `content`에서 **첫 번째 `type === "text"` 블록**의 JSON을 파싱한다(adaptive thinking 시 앞에 thinking 블록이 옴).
- 파싱 전에 `stop_reason`을 검사한다: `"refusal"` → 사용자에게 거부 안내, `"max_tokens"` → 출력 잘림 안내(대본 분할 권유). 그래야 불완전 JSON으로 인한 예외를 피한다.
- `max_tokens`는 여유 있게(번역 16000, 제목 8000 권장). 비스트리밍 기준 ~16000 이하가 안전.

## 번역·현지화 스키마

```json
{
  "type": "object",
  "properties": {
    "localized":        { "type": "string" },
    "furigana":         { "type": "string" },
    "back_translation": { "type": "string" },
    "notes":            { "type": "array", "items": { "type": "string" } },
    "vocabulary": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "word":    { "type": "string" },
          "reading": { "type": "string" },
          "meaning": { "type": "string" }
        },
        "required": ["word", "reading", "meaning"],
        "additionalProperties": false
      }
    }
  },
  "required": ["localized", "furigana", "back_translation", "notes", "vocabulary"],
  "additionalProperties": false
}
```

**system 프롬프트 요지**: "한국어 대본을 일본어로 현지화하는 전문 번역가. 직역이 아니라 문화적 뉘앙스·호칭·관용표현을 각색하되, 지정된 JLPT 레벨의 어휘·문법 범위를 반드시 지킨다. 레벨을 벗어나는 한자·문법은 더 쉬운 표현으로 바꾸되 의미는 보존한다."

**user 프롬프트 요지**: `# 대상 JLPT 레벨: <레벨 라벨>` + 해당 레벨 가이드라인(`jlpt-levels.md`) + `# 한국어 원본 대본` + 대본.

## 제목 추천 스키마

```json
{
  "type": "object",
  "properties": {
    "titles": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "japanese":       { "type": "string" },
          "reading":        { "type": "string" },
          "korean_meaning": { "type": "string" },
          "style":          { "type": "string" },
          "rationale":      { "type": "string" }
        },
        "required": ["japanese", "reading", "korean_meaning", "style", "rationale"],
        "additionalProperties": false
      }
    }
  },
  "required": ["titles"],
  "additionalProperties": false
}
```

**system 프롬프트 요지**: "일본 콘텐츠 시장을 아는 카피라이터. 대본의 핵심 주제·감정을 포착해 눈길을 끄는 일본어 제목을, 서로 다른 톤(감성적·임팩트·직설적·문학적 등)으로 다양하게 제안한다."

## 참고 구현

이 저장소의 동작하는 전체 구현:
- `server.js` — Express + Anthropic SDK, `/api/translate`·`/api/titles` 엔드포인트, stop_reason 처리.
- `jlpt.js` — 레벨별 가이드라인(스킬의 `jlpt-levels.md`와 동일 내용).
- `public/` — 순수 HTML/CSS/JS 프론트엔드.
