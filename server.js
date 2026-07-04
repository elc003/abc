import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { JLPT_LEVELS, isValidLevel } from "./jlpt.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// .env 파일이 있으면 자동으로 읽어 process.env에 넣는다 (Node 20.12+ 내장, 의존성 불필요).
// 없으면 그대로 넘어가고, 기존 환경변수(export 등)를 사용한다.
try {
  process.loadEnvFile(path.join(__dirname, ".env"));
} catch {
  /* .env 파일이 없으면 무시 */
}

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const MODEL = "claude-opus-4-8";

// 클라이언트는 ANTHROPIC_API_KEY 환경변수(또는 ant auth 프로필)에서 자격증명을 해결한다.
const client = new Anthropic();

function hasCredentials() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

// 모델 출력 자체의 문제(거부/잘림/파싱 실패)를 나타내는 오류.
class ModelOutputError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

// 응답의 stop_reason을 검사한 뒤, 첫 번째 text 블록의 JSON을 파싱한다.
// (adaptive thinking 사용 시 앞에 thinking 블록이 오므로 text 블록만 골라낸다.)
function parseJsonFromResponse(response) {
  if (response.stop_reason === "refusal") {
    throw new ModelOutputError(
      "안전 정책에 의해 요청이 거부되었습니다. 대본 내용을 확인하고 다시 시도해 주세요.",
      422,
    );
  }
  if (response.stop_reason === "max_tokens") {
    throw new ModelOutputError(
      "출력이 최대 길이를 초과해 중간에 잘렸습니다. 대본을 더 짧게 나누어 시도해 주세요.",
      502,
    );
  }
  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock) {
    throw new ModelOutputError("모델 응답에 결과 텍스트가 없습니다. 다시 시도해 주세요.");
  }
  try {
    return JSON.parse(textBlock.text);
  } catch {
    throw new ModelOutputError("모델 응답을 해석하지 못했습니다. 다시 시도해 주세요.");
  }
}

function handleApiError(res, err) {
  if (err instanceof ModelOutputError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  if (err instanceof Anthropic.AuthenticationError) {
    return res.status(401).json({
      error: "인증 실패: ANTHROPIC_API_KEY가 올바른지 확인하세요.",
    });
  }
  if (err instanceof Anthropic.RateLimitError) {
    return res.status(429).json({ error: "요청이 너무 많습니다. 잠시 후 다시 시도하세요." });
  }
  if (err instanceof Anthropic.APIError) {
    return res.status(err.status || 500).json({ error: `API 오류: ${err.message}` });
  }
  return res.status(500).json({ error: err.message || "알 수 없는 오류가 발생했습니다." });
}

// -------------------- 번역/현지화 --------------------

const TRANSLATE_SCHEMA = {
  type: "object",
  properties: {
    localized: {
      type: "string",
      description: "JLPT 레벨에 맞춰 현지화한 일본어 대본",
    },
    furigana: {
      type: "string",
      description:
        "한자에 후리가나를 괄호로 병기한 버전. 예: 私(わたし)は学生(がくせい)です。",
    },
    back_translation: {
      type: "string",
      description: "현지화 결과를 다시 한국어로 옮긴 역번역(검수용)",
    },
    notes: {
      type: "array",
      description: "현지화 과정에서 내린 주요 선택과 이유(문화적 각색, 존댓말 처리 등)",
      items: { type: "string" },
    },
    vocabulary: {
      type: "array",
      description: "대본에 등장하는 핵심 어휘 목록",
      items: {
        type: "object",
        properties: {
          word: { type: "string" },
          reading: { type: "string" },
          meaning: { type: "string", description: "한국어 뜻" },
        },
        required: ["word", "reading", "meaning"],
        additionalProperties: false,
      },
    },
  },
  required: ["localized", "furigana", "back_translation", "notes", "vocabulary"],
  additionalProperties: false,
};

app.post("/api/translate", async (req, res) => {
  try {
    const { script, level } = req.body || {};
    if (!script || typeof script !== "string" || !script.trim()) {
      return res.status(400).json({ error: "번역할 대본(script)을 입력하세요." });
    }
    if (!isValidLevel(level)) {
      return res.status(400).json({ error: "유효한 JLPT 레벨(N5~N1)을 선택하세요." });
    }
    if (!hasCredentials()) {
      return res.status(401).json({
        error: "서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다. 환경변수를 확인하세요.",
      });
    }

    const levelInfo = JLPT_LEVELS[level];
    const system =
      "당신은 한국어 대본을 일본어로 현지화(로컬라이제이션)하는 전문 번역가입니다. " +
      "단순 직역이 아니라, 대상 시청자가 자연스럽게 느끼도록 문화적 뉘앙스·호칭·관용표현을 각색합니다. " +
      "동시에 지정된 JLPT 레벨의 어휘·문법 범위를 반드시 지켜, 해당 레벨 학습자가 이해할 수 있는 " +
      "일본어로 다듬습니다. 레벨을 벗어나는 한자·문법은 더 쉬운 표현으로 바꾸되 의미는 보존합니다.";

    const userPrompt =
      `# 대상 JLPT 레벨: ${levelInfo.label}\n` +
      `${levelInfo.guidance}\n\n` +
      `# 한국어 원본 대본\n${script}\n\n` +
      "위 대본을 지정한 JLPT 레벨에 맞는 자연스러운 일본어로 현지화해 주세요.";

    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      output_config: { format: { type: "json_schema", schema: TRANSLATE_SCHEMA } },
      system,
      messages: [{ role: "user", content: userPrompt }],
    });

    return res.json({ level, ...parseJsonFromResponse(response) });
  } catch (err) {
    return handleApiError(res, err);
  }
});

// -------------------- 제목 추천 --------------------

const TITLES_SCHEMA = {
  type: "object",
  properties: {
    titles: {
      type: "array",
      description: "추천 일본어 제목 목록",
      items: {
        type: "object",
        properties: {
          japanese: { type: "string", description: "일본어 제목" },
          reading: { type: "string", description: "제목의 후리가나/읽는 법" },
          korean_meaning: { type: "string", description: "제목의 한국어 뜻" },
          style: {
            type: "string",
            description: "제목의 톤/스타일 (예: 감성적, 임팩트, 직설적, 문학적 등)",
          },
          rationale: { type: "string", description: "이 제목을 추천하는 이유" },
        },
        required: ["japanese", "reading", "korean_meaning", "style", "rationale"],
        additionalProperties: false,
      },
    },
  },
  required: ["titles"],
  additionalProperties: false,
};

app.post("/api/titles", async (req, res) => {
  try {
    const { script, level, count } = req.body || {};
    if (!script || typeof script !== "string" || !script.trim()) {
      return res.status(400).json({ error: "제목을 추천할 대본(script)을 입력하세요." });
    }
    if (!hasCredentials()) {
      return res.status(401).json({
        error: "서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다. 환경변수를 확인하세요.",
      });
    }
    const n = Math.min(Math.max(parseInt(count, 10) || 5, 1), 10);
    const levelInfo = isValidLevel(level) ? JLPT_LEVELS[level] : null;

    const system =
      "당신은 일본 콘텐츠 시장을 잘 아는 카피라이터이자 편집자입니다. " +
      "주어진 대본의 핵심 주제와 감정을 포착해, 시청자의 눈길을 끄는 매력적인 일본어 제목을 제안합니다. " +
      "서로 다른 톤(감성적, 임팩트 있는, 직설적, 문학적 등)으로 다양하게 제시합니다.";

    const userPrompt =
      (levelInfo
        ? `# 참고 JLPT 레벨: ${levelInfo.label}\n제목도 가급적 이 레벨 어휘로 이해 가능하게 해주세요.\n\n`
        : "") +
      `# 대본\n${script}\n\n` +
      `서로 다른 스타일로 매력적인 일본어 제목을 ${n}개 추천해 주세요.`;

    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      output_config: { format: { type: "json_schema", schema: TITLES_SCHEMA } },
      system,
      messages: [{ role: "user", content: userPrompt }],
    });

    return res.json(parseJsonFromResponse(response));
  } catch (err) {
    return handleApiError(res, err);
  }
});

// JLPT 레벨 메타데이터 (프론트엔드 셀렉트 구성용)
app.get("/api/levels", (_req, res) => {
  res.json(
    Object.entries(JLPT_LEVELS).map(([key, v]) => ({ key, label: v.label })),
  );
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n  JLPT 현지화 스튜디오`);
  console.log(`  ▶ 브라우저에서 열기:  http://localhost:${PORT}\n`);
  if (hasCredentials()) {
    console.log("  ✅ ANTHROPIC_API_KEY 감지됨 — 번역·제목 추천을 사용할 수 있습니다.");
  } else {
    console.warn("  ⚠️  ANTHROPIC_API_KEY가 없습니다. .env 파일에 키를 넣거나 환경변수로 설정하세요.");
    console.warn("     (키가 없으면 화면은 뜨지만 번역 요청 시 안내 메시지가 표시됩니다.)");
  }
  console.log("");
});
