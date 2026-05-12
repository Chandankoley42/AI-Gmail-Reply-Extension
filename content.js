// Injects the AI Reply sidebar into Gmail.

(function () {
  if (window.__aiReplySidebarLoaded) return;
  window.__aiReplySidebarLoaded = true;

  const TONES = [
    { value: "formal", label: "Formal" },
    { value: "friendly", label: "Friendly" },
    { value: "short", label: "Short" },
    { value: "aggressive", label: "Aggressive" }
  ];

  function el(tag, props = {}, children = []) {
    const e = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (k === "class") e.className = v;
      else if (k === "style") e.setAttribute("style", v);
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "html") e.innerHTML = v;
      else e.setAttribute(k, v);
    });
    (Array.isArray(children) ? children : [children]).forEach((c) => {
      if (c == null) return;
      e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return e;
  }

  function getOpenEmailContext() {
    // Gmail open-thread heuristic
    const subjEl = document.querySelector("h2.hP");
    const subject = subjEl ? subjEl.innerText.trim() : "";
    const messages = document.querySelectorAll(".adn .a3s.aiL, .adn .a3s");
    let body = "";
    let from = "";
    if (messages.length) {
      const last = messages[messages.length - 1];
      body = (last.innerText || "").trim();
      const fromEl = last.closest(".adn")?.querySelector(".gD");
      if (fromEl) from = fromEl.getAttribute("email") || fromEl.innerText;
    }
    return { subject, from, body };
  }

  function getActiveComposeBox() {
    // Active reply/compose textbox
    const boxes = document.querySelectorAll('div[aria-label="Message Body"][contenteditable="true"], div[g_editable="true"][contenteditable="true"]');
    if (!boxes.length) return null;
    return boxes[boxes.length - 1];
  }

  function clickReplyButton() {
    const btn = document.querySelector('span[role="link"][aria-label*="Reply"], div[role="button"][aria-label*="Reply"], span.ams.bkH');
    if (btn) btn.click();
  }

  function insertIntoCompose(text) {
    let box = getActiveComposeBox();
    if (!box) {
      clickReplyButton();
      setTimeout(() => {
        box = getActiveComposeBox();
        if (box) writeToBox(box, text);
      }, 600);
      return;
    }
    writeToBox(box, text);
  }

  function writeToBox(box, text) {
    box.focus();
    const html = text.split(/\n\n+/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
    box.innerHTML = html + box.innerHTML;
    box.dispatchEvent(new InputEvent("input", { bubbles: true }));
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function buildSidebar() {
    const root = el("div", { id: "ai-reply-sidebar", class: "airs collapsed" });

    const toggle = el("button", { class: "airs-toggle", title: "AI Reply" }, "✦");
    toggle.addEventListener("click", () => root.classList.toggle("collapsed"));

    const header = el("div", { class: "airs-header" }, [
      el("div", { class: "airs-title" }, "AI Email Reply"),
      el("button", { class: "airs-close", onclick: () => root.classList.add("collapsed") }, "×")
    ]);

    const toneRow = el("div", { class: "airs-tones" },
      TONES.map((t, i) =>
        el("button", {
          class: "airs-tone" + (i === 1 ? " active" : ""),
          "data-tone": t.value,
          onclick: (e) => {
            root.querySelectorAll(".airs-tone").forEach((b) => b.classList.remove("active"));
            e.currentTarget.classList.add("active");
          }
        }, t.label)
      )
    );

    const actions = el("div", { class: "airs-actions" }, [
      el("button", { class: "airs-btn primary", onclick: () => run("reply") }, "Generate Reply"),
      el("button", { class: "airs-btn", onclick: () => run("summarize") }, "Summarize Email"),
      el("button", { class: "airs-btn", onclick: () => run("grammar") }, "Fix Grammar in Reply")
    ]);

    const status = el("div", { class: "airs-status" });
    const output = el("textarea", { class: "airs-output", placeholder: "Generated text will appear here…" });

    const outputActions = el("div", { class: "airs-out-actions" }, [
      el("button", { class: "airs-btn", onclick: () => { navigator.clipboard.writeText(output.value); flash("Copied"); } }, "Copy"),
      el("button", { class: "airs-btn primary", onclick: () => { if (output.value) insertIntoCompose(output.value); flash("Inserted into reply"); } }, "Insert into Reply")
    ]);

    const footer = el("div", { class: "airs-footer" }, [
      el("a", { href: "#", onclick: (e) => { e.preventDefault(); chrome.runtime.sendMessage({ type: "openOptions" }); chrome.runtime.openOptionsPage?.(); } }, "Settings")
    ]);

    root.append(toggle, header, toneRow, actions, status, output, outputActions, footer);
    document.body.appendChild(root);

    function flash(msg) {
      status.textContent = msg;
      setTimeout(() => { if (status.textContent === msg) status.textContent = ""; }, 2000);
    }

    function getTone() {
      return root.querySelector(".airs-tone.active")?.getAttribute("data-tone") || "friendly";
    }

    function run(action) {
      const tone = getTone();
      let payload;
      if (action === "grammar") {
        const box = getActiveComposeBox();
        const text = box ? box.innerText.trim() : output.value.trim();
        if (!text) { flash("No text in reply box to fix."); return; }
        payload = { text };
      } else {
        payload = getOpenEmailContext();
        if (!payload.body) { flash("Open an email first."); return; }
      }
      status.textContent = "Generating…";
      output.value = "";
      chrome.runtime.sendMessage({ type: "generate", action, tone, payload }, (res) => {
        if (chrome.runtime.lastError) { status.textContent = "Error: " + chrome.runtime.lastError.message; return; }
        if (!res?.ok) { status.textContent = "Error: " + (res?.error || "unknown"); return; }
        output.value = res.result;
        status.textContent = "Done";
        setTimeout(() => { if (status.textContent === "Done") status.textContent = ""; }, 1500);
      });
    }
  }

  function init() {
    if (document.getElementById("ai-reply-sidebar")) return;
    buildSidebar();
  }

  // Gmail loads dynamically; observe until body is ready
  if (document.body) init();
  else {
    const obs = new MutationObserver(() => {
      if (document.body) { obs.disconnect(); init(); }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
