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

function findComposeEditor(toolbar) {
  const container =
    toolbar.closest('[role="region"], [aria-label*="Compose"], [data-test-id]') ||
    document;
  return (
    container.querySelector('[role="textbox"][aria-label*="Message body"]') ||
    container.querySelector('[contenteditable="true"][aria-label*="Message body"]') ||
    document.querySelector('[role="textbox"][aria-label*="Message body"]')
  );
}

async function runPolish(editor, tone, polishBtn, undoBtn) {
  const originalText = editor.innerText.trim();
  if (!originalText) {
    showToast("Type a draft first before polishing.", true);
    return;
  }

  // Save snapshot for Undo
  draftSnapshots.set(editor, editor.innerHTML);
  polishBtn.disabled = true;
  polishBtn.textContent = "Polishing...";

  const toneInstructions = {
    professional: "Rewrite this email draft to be clear, polite, and professional.",
    concise: "Rewrite this email draft to be concise and direct while keeping the main point.",
    friendly: "Rewrite this email draft to sound warm, approachable, and natural.",
    grammar: "Fix only grammar, spelling, and punctuation without changing my tone or phrasing."
  };

  const systemPrompt = `${toneInstructions[tone] || toneInstructions.professional} Return ONLY the polished email body text with no preamble, quotes, or commentary.`;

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

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    const polished = data?.choices?.[0]?.message?.content?.trim();
    if (!polished) throw new Error("Empty AI response");

    // Replace text in-place safely for Outlook's React editor
    editor.focus();
    document.execCommand("selectAll", false, null);
    document.execCommand("insertText", false, polished);

    undoBtn.style.display = "inline-flex";
    showToast("Draft polished. Review before sending.");
  } catch (err) {
    console.error("[Google-ify Outlook] Polish error:", err);
    showToast(`Polish failed (${err.message}). Check AI endpoint in extension popup.`, true);
  } finally {
    polishBtn.disabled = false;
    polishBtn.textContent = "Polish";
  }
}

function injectPolishButtons() {
  if (!currentSettings.enabled) return;

  // Locate Outlook compose Send buttons to anchor the inline Polish toolbar next to them
  const sendButtons = document.querySelectorAll('button[aria-label="Send"], button[title*="Send"]');
  sendButtons.forEach((sendBtn) => {
    const toolbar = sendBtn.parentElement;
    if (!toolbar || toolbar.querySelector(".go-polish-wrap")) return;

    const wrap = document.createElement("div");
    wrap.className = "go-polish-wrap";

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

    polishBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const editor = findComposeEditor(toolbar);
      if (!editor) {
        showToast("Could not locate the message editor.", true);
        return;
      }
      runPolish(editor, toneSelect.value, polishBtn, undoBtn);
    });

    undoBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const editor = findComposeEditor(toolbar);
      if (editor && draftSnapshots.has(editor)) {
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
    toolbar.appendChild(wrap);
  });
}

// Initial load & live updates from popup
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

// Watch DOM for dynamically opened compose panes
const observer = new MutationObserver(() => {
  injectPolishButtons();
});
observer.observe(document.documentElement, { childList: true, subtree: true });
