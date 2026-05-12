// Background service worker — proxies AI calls using user's stored API key.
// Supports OpenAI, Anthropic, and Google Gemini.

const TONE_INSTRUCTIONS = {
  formal: "Write in a polished, professional, formal tone. Use complete sentences and respectful language.",
  friendly: "Write in a warm, friendly, conversational tone. Be approachable but still professional.",
  short: "Write an extremely concise reply. Maximum 2-3 short sentences. No fluff.",
  aggressive: "Write a firm, assertive, direct tone. Be blunt and uncompromising while remaining professional (no insults)."
};

const DEFAULT_MODELS = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
  gemini: "gemini-1.5-flash"
};

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(
      ["provider", "apiKey", "openaiKey", "anthropicKey", "geminiKey", "model", "tone"],
      (s) => {
        const provider = s.provider || "openai";
        // Per-provider key, with fallback to legacy "apiKey" for openai users
        const keyMap = {
          openai: s.openaiKey || (provider === "openai" ? s.apiKey : "") || "",
          anthropic: s.anthropicKey || "",
          gemini: s.geminiKey || ""
        };
        resolve({
          provider,
          apiKey: keyMap[provider] || "",
          model: s.model || DEFAULT_MODELS[provider],
          tone: s.tone || "friendly"
        });
      }
    );
  });
}

async function callOpenAI({ system, user, apiKey, model }) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ],
      temperature: 0.7
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `OpenAI error ${res.status}`);
  return data.choices?.[0]?.message?.content?.trim() || "";
}

async function callAnthropic({ system, user, apiKey, model }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      system,
      messages: [{ role: "user", content: user }]
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Anthropic error ${res.status}`);
  return (data.content?.[0]?.text || "").trim();
}

async function callGemini({ system, user, apiKey, model }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { role: "system", parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0.7 }
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Gemini error ${res.status}`);
  return (data.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
}

async function callProvider({ provider, system, user, apiKey, model }) {
  if (provider === "anthropic") return callAnthropic({ system, user, apiKey, model });
  if (provider === "gemini") return callGemini({ system, user, apiKey, model });
  return callOpenAI({ system, user, apiKey, model });
}

function buildPrompt(action, payload, tone) {
  if (action === "reply") {
    return {
      system: `You are an AI email assistant. ${TONE_INSTRUCTIONS[tone] || TONE_INSTRUCTIONS.friendly} Output ONLY the reply body — no subject line, no "Hi [Name]" placeholders unless a real name is known, no commentary.`,
      user: `Write a reply to the following email:\n\nSubject: ${payload.subject || "(no subject)"}\nFrom: ${payload.from || "(unknown)"}\n\n---\n${payload.body || ""}\n---`
    };
  }
  if (action === "grammar") {
    return {
      system: "You are a grammar and spelling corrector. Return the corrected text only, preserving the author's voice, tone, and meaning. No explanations.",
      user: payload.text || ""
    };
  }
  if (action === "summarize") {
    return {
      system: "You are an email summarizer. Return 3-5 concise bullet points capturing the key points and any action items. Use '- ' bullets.",
      user: `Summarize this email:\n\nSubject: ${payload.subject || ""}\n\n${payload.body || ""}`
    };
  }
  throw new Error(`Unknown action: ${action}`);
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      const settings = await getSettings();
      if (msg.type === "test") {
        if (!settings.apiKey) throw new Error(`No ${settings.provider} API key set.`);
        const out = await callProvider({
          provider: settings.provider,
          system: "Reply with the single word: OK",
          user: "ping",
          apiKey: settings.apiKey,
          model: settings.model
        });
        sendResponse({ ok: true, result: out });
        return;
      }
      if (msg.type === "generate") {
        if (!settings.apiKey) throw new Error(`No ${settings.provider} API key set. Open extension Options to add one.`);
        const tone = msg.tone || settings.tone;
        const { system, user } = buildPrompt(msg.action, msg.payload || {}, tone);
        const result = await callProvider({
          provider: settings.provider,
          system,
          user,
          apiKey: settings.apiKey,
          model: settings.model
        });
        sendResponse({ ok: true, result });
        return;
      }
      sendResponse({ ok: false, error: "Unknown message type" });
    } catch (e) {
      sendResponse({ ok: false, error: e.message || String(e) });
    }
  })();
  return true; // async
});
