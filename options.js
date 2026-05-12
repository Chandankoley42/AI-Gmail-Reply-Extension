const $ = (id) => document.getElementById(id);

const DEFAULT_MODELS = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
  gemini: "gemini-1.5-flash"
};

let currentProvider = "openai";
let savedModelByProvider = {};

function showGroup(provider) {
  document.querySelectorAll(".key-group").forEach((g) => g.classList.remove("active"));
  $(`group-${provider}`).classList.add("active");
}

chrome.storage.local.get(
  ["provider", "apiKey", "openaiKey", "anthropicKey", "geminiKey", "model", "tone", "modelByProvider"],
  (s) => {
    currentProvider = s.provider || "openai";
    $("provider").value = currentProvider;
    // Migrate legacy single apiKey -> openaiKey
    $("openaiKey").value = s.openaiKey || s.apiKey || "";
    $("anthropicKey").value = s.anthropicKey || "";
    $("geminiKey").value = s.geminiKey || "";
    savedModelByProvider = s.modelByProvider || {};
    $("model").value = savedModelByProvider[currentProvider] || s.model || DEFAULT_MODELS[currentProvider];
    $("tone").value = s.tone || "friendly";
    showGroup(currentProvider);
  }
);

$("provider").addEventListener("change", (e) => {
  // Remember model for old provider
  savedModelByProvider[currentProvider] = $("model").value.trim();
  currentProvider = e.target.value;
  $("model").value = savedModelByProvider[currentProvider] || DEFAULT_MODELS[currentProvider];
  showGroup(currentProvider);
});

$("save").addEventListener("click", () => {
  savedModelByProvider[currentProvider] = $("model").value.trim() || DEFAULT_MODELS[currentProvider];
  chrome.storage.local.set({
    provider: currentProvider,
    openaiKey: $("openaiKey").value.trim(),
    anthropicKey: $("anthropicKey").value.trim(),
    geminiKey: $("geminiKey").value.trim(),
    model: savedModelByProvider[currentProvider],
    modelByProvider: savedModelByProvider,
    tone: $("tone").value
  }, () => setStatus("Saved.", "ok"));
});

$("test").addEventListener("click", () => {
  setStatus("Testing…", "");
  chrome.runtime.sendMessage({ type: "test" }, (res) => {
    if (!res?.ok) setStatus("Failed: " + (res?.error || "unknown"), "err");
    else setStatus("Connection OK ✓", "ok");
  });
});

function setStatus(msg, cls) {
  const s = $("status");
  s.textContent = msg;
  s.className = "status " + (cls || "");
}
