const $ = (id) => document.getElementById(id);

const el = {
  script: $("script"),
  level: $("level"),
  count: $("count"),
  translateBtn: $("translate-btn"),
  titlesBtn: $("titles-btn"),
  error: $("error"),
  loading: $("loading"),
  placeholder: $("placeholder"),
  translateResult: $("translate-result"),
  titlesResult: $("titles-result"),
  resultLevel: $("result-level"),
  localized: $("localized"),
  furigana: $("furigana"),
  backTranslation: $("back-translation"),
  notes: $("notes"),
  vocabularyBody: document.querySelector("#vocabulary tbody"),
  titlesList: $("titles-list"),
};

// JLPT 레벨 목록 로드
async function loadLevels() {
  try {
    const levels = await fetch("/api/levels").then((r) => r.json());
    el.level.innerHTML = levels
      .map((l) => `<option value="${l.key}">${l.label}</option>`)
      .join("");
    el.level.value = "N3";
  } catch {
    el.level.innerHTML = ["N5", "N4", "N3", "N2", "N1"]
      .map((k) => `<option value="${k}">${k}</option>`)
      .join("");
  }
}

function showError(msg) {
  el.error.textContent = msg;
  el.error.hidden = false;
}
function clearError() {
  el.error.hidden = true;
}

function setLoading(on) {
  el.loading.hidden = !on;
  el.translateBtn.disabled = on;
  el.titlesBtn.disabled = on;
  if (on) {
    el.placeholder.hidden = true;
    el.translateResult.hidden = true;
    el.titlesResult.hidden = true;
  }
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

function validateScript() {
  const script = el.script.value.trim();
  if (!script) {
    showError("먼저 한글 대본을 입력하세요.");
    return null;
  }
  clearError();
  return script;
}

el.translateBtn.addEventListener("click", async () => {
  const script = validateScript();
  if (!script) return;
  setLoading(true);
  try {
    const data = await postJson("/api/translate", { script, level: el.level.value });
    renderTranslate(data);
  } catch (err) {
    showError(err.message);
    el.placeholder.hidden = false;
  } finally {
    setLoading(false);
  }
});

el.titlesBtn.addEventListener("click", async () => {
  const script = validateScript();
  if (!script) return;
  setLoading(true);
  try {
    const data = await postJson("/api/titles", {
      script,
      level: el.level.value,
      count: Number(el.count.value),
    });
    renderTitles(data);
  } catch (err) {
    showError(err.message);
    el.placeholder.hidden = false;
  } finally {
    setLoading(false);
  }
});

function renderTranslate(data) {
  el.resultLevel.textContent = data.level || "";
  el.localized.textContent = data.localized || "";
  el.furigana.textContent = data.furigana || "";
  el.backTranslation.textContent = data.back_translation || "";

  el.notes.innerHTML = (data.notes || [])
    .map((n) => `<li>${escapeHtml(n)}</li>`)
    .join("");

  el.vocabularyBody.innerHTML = (data.vocabulary || [])
    .map(
      (v) =>
        `<tr><td>${escapeHtml(v.word)}</td><td>${escapeHtml(v.reading)}</td><td>${escapeHtml(v.meaning)}</td></tr>`,
    )
    .join("");

  el.translateResult.hidden = false;
  el.titlesResult.hidden = true;
  el.placeholder.hidden = true;
}

function renderTitles(data) {
  el.titlesList.innerHTML = (data.titles || [])
    .map(
      (t) => `
      <div class="title-item">
        <span class="style-tag">${escapeHtml(t.style)}</span>
        <div class="jp">${escapeHtml(t.japanese)}</div>
        <div class="reading">${escapeHtml(t.reading)}</div>
        <div class="meaning">${escapeHtml(t.korean_meaning)}</div>
        <p class="rationale">${escapeHtml(t.rationale)}</p>
      </div>`,
    )
    .join("");

  el.titlesResult.hidden = false;
  el.translateResult.hidden = true;
  el.placeholder.hidden = true;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

loadLevels();
