const DEFAULT_SETTINGS = {
  enabled: true,
  gmailLayout: true,
  activeTheme: "gruvbox",
  colors: {
    bg: "#1d2021",
    surface: "#282828",
    surfaceAlt: "#3c3836",
    accent: "#fe8019",
    text: "#ebdbb2"
  },
  bgImage: "",
  bgBlur: 8,
  cardOpacity: 0.92,
  bgDim: 0.35,
  aiEndpoint: "http://localhost:11434/v1/chat/completions",
  aiModel: "qwen2.5-coder:latest",
  aiApiKey: ""
};

let currentSettings = { ...DEFAULT_SETTINGS };
const draftSnapshots = new WeakMap();

function applySettings(s) {
  currentSettings = { ...DEFAULT_SETTINGS, ...s };
  const root = document.documentElement;
  document.body.classList.toggle("go-enabled", Boolean(currentSettings.enabled));
  document.body.classList.toggle(
    "go-layout-gmail",
    Boolean(currentSettings.enabled && currentSettings.gmailLayout)
  );

  const c = currentSettings.colors || DEFAULT_SETTINGS.colors;
  root.style.setProperty("--go-bg", c.bg);
  root.style.setProperty("--go-surface", c.surface);
  root.style.setProperty("--go-surface-alt", c.surfaceAlt);
  root.style.setProperty("--go-accent", c.accent);
  root.style.setProperty("--go-text", c.text);
  root.style.setProperty("--go-bg-blur", `${currentSettings.bgBlur}px`);
  root.style.setProperty("--go-card-opacity", String(currentSettings.cardOpacity));
  root.style.setProperty("--go-bg-dim", String(currentSettings.bgDim));
  root.style.setProperty(
    "--go-bg-image",
    currentSettings.bgImage ? `url("${currentSettings.bgImage}")` : "none"
  );
}

function showToast(msg, isError = false) {
  const existing = document.querySelector(".go-toast");
  if (existing) existing.remove();
  const toast = document.createElement("div");
  toast.className = "go-toast";
  toast.textContent = msg;
  if (isError) toast.style.borderLeftColor = "#fb4934";
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function getAllComposeEditors() {
  return Array.from(
    document.querySelectorAll(
      '[role="textbox"][aria-label*="Message body"], [contenteditable="true"][aria-label*="Message body"], [role="textbox"][contenteditable="true"]'
    )
  ).filter((el) => {
    // Ignore tiny inputs like Subject or Search
    const rect = el.getBoundingClientRect();
    return rect.height > 60 && rect.width > 150;
  });
}

function createPolishBar(editor) {
  const wrap = document.createElement("div");
  wrap.className = "go-polish-wrap";
  wrap.dataset.goInjected = "true";

  const polishBtn = document.createElement("button");
  polishBtn.type = "button";
  polishBtn.className = "go-polish-btn";
  polishBtn.textContent = "Polish";

  const toneSelect = document.createElement("select");
  toneSelect.className = "go-polish-select";
  toneSelect.innerHTML = `
    <option value="professional">Professional</option>
    <option value="concise">Concise</option>
    <option value="friendly">Friendly</option>
    <option value="grammar">Grammar Only</option>
  `;

  const undoBtn = document.createElement("button");
  undoBtn.type = "button";
  undoBtn.className = "go-undo-btn";
  undoBtn.textContent = "Undo";
  undoBtn.style.display = "none";

  polishBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const originalText = editor.innerText.trim();
    if (!originalText) {
      showToast("Type a draft first before polishing.", true);
      return;
    }

    draftSnapshots.set(editor, editor.innerHTML);
    polishBtn.disabled = true;
    polishBtn.textContent = "Polishing...";

    const toneInstructions = {
      professional: "Rewrite this email draft to be clear, polite, and professional.",
      concise: "Rewrite this email draft to be concise and direct while keeping the main point.",
      friendly: "Rewrite this email draft to sound warm, approachable, and natural.",
      grammar: "Fix only grammar, spelling, and punctuation without changing my tone or phrasing."
    };

    const systemPrompt = `${toneInstructions[toneSelect.value] || toneInstructions.professional} Return ONLY the polished email body text with no preamble, quotes, or commentary.`;

    try {
      const headers = { "Content-Type": "application/json" };
      if (currentSettings.aiApiKey && currentSettings.aiApiKey.trim()) {
        headers["Authorization"] = `Bearer ${currentSettings.aiApiKey.trim()}`;
      }

      const res = await fetch(currentSettings.aiEndpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: currentSettings.aiModel,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: originalText }
          ],
          temperature: 0.4
        })
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const polished = data?.choices?.[0]?.message?.content?.trim();
      if (!polished) throw new Error("Empty AI response");

      editor.focus();
      document.execCommand("selectAll", false, null);
      document.execCommand("insertText", false, polished);
      undoBtn.style.display = "inline-flex";
      showToast("Draft polished. Review before sending.");
    } catch (err) {
      console.error("[Google-ify Outlook] Polish error:", err);
      showToast(`Polish failed (${err.message}). Check AI endpoint in popup.`, true);
    } finally {
      polishBtn.disabled = false;
      polishBtn.textContent = "Polish";
    }
  });

  undoBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (draftSnapshots.has(editor)) {
      editor.focus();
      editor.innerHTML = draftSnapshots.get(editor);
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      undoBtn.style.display = "none";
      showToast("Reverted to original draft.");
    }
  });

  wrap.appendChild(polishBtn);
  wrap.appendChild(toneSelect);
  wrap.appendChild(undoBtn);
  return wrap;
}

function injectPolishButtons() {
  if (!currentSettings.enabled) return;

  const editors = getAllComposeEditors();
  editors.forEach((editor) => {
    // Skip if already attached next to this editor
    const parent = editor.parentElement;
    if (!parent || parent.querySelector(".go-polish-wrap")) return;

    // Try placing it right above the message body so it is always visible & never clipped
    const bar = createPolishBar(editor);
    bar.style.marginBottom = "8px";
    parent.insertBefore(bar, editor);
  });
}

chrome.storage.local.get(["goSettings"], (result) => {
  applySettings(result.goSettings || DEFAULT_SETTINGS);
  injectPolishButtons();
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "GO_UPDATE_SETTINGS") {
    applySettings(msg.settings);
    injectPolishButtons();
  }
});

let injectTimer = null;
const observer = new MutationObserver(() => {
  clearTimeout(injectTimer);
  injectTimer = setTimeout(injectPolishButtons, 250);
});
observer.observe(document.documentElement, { childList: true, subtree: true });
