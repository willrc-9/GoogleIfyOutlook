const PRESETS = {
  gruvbox: {
    bg: "#1d2021",
    surface: "#282828",
    surfaceAlt: "#3c3836",
    accent: "#fe8019",
    text: "#ebdbb2"
  },
  midnight: {
    bg: "#000000",
    surface: "#0d0d0d",
    surfaceAlt: "#1a1a1a",
    accent: "#3b82f6",
    text: "#f3f4f6"
  },
  gmailLight: {
    bg: "#f6f8fc",
    surface: "#ffffff",
    surfaceAlt: "#eaf1fb",
    accent: "#0b57d0",
    text: "#1f1f1f"
  },
  gmailDark: {
    bg: "#1f1f1f",
    surface: "#2d2e30",
    surfaceAlt: "#3c4043",
    accent: "#8ab4f8",
    text: "#e8eaed"
  },
  catppuccin: {
    bg: "#1e1e2e",
    surface: "#181825",
    surfaceAlt: "#313244",
    accent: "#cba6f7",
    text: "#cdd6f4"
  }
};

const DEFAULT_SETTINGS = {
  enabled: true,
  gmailLayout: true,
  activeTheme: "gruvbox",
  colors: { ...PRESETS.gruvbox },
  customThemes: [],
  bgImage: "",
  bgBlur: 8,
  cardOpacity: 0.92,
  bgDim: 0.35,
  aiEndpoint: "http://localhost:11434/v1/chat/completions",
  aiModel: "qwen2.5-coder:latest",
  aiApiKey: ""
};

let state = { ...DEFAULT_SETTINGS };

const el = (id) => document.getElementById(id);

function syncInputs() {
  el("enabled").checked = state.enabled;
  el("gmailLayout").checked = state.gmailLayout;
  el("presetSelect").value = PRESETS[state.activeTheme] ? state.activeTheme : "gruvbox";
  el("colorBg").value = state.colors.bg;
  el("colorSurface").value = state.colors.surface;
  el("colorSurfaceAlt").value = state.colors.surfaceAlt;
  el("colorAccent").value = state.colors.accent;
  el("colorText").value = state.colors.text;
  el("bgImageUrl").value = state.bgImage.startsWith("data:") ? "" : state.bgImage;
  el("bgBlur").value = state.bgBlur;
  el("bgBlurVal").textContent = state.bgBlur;
  el("cardOpacity").value = Math.round(state.cardOpacity * 100);
  el("cardOpacityVal").textContent = Math.round(state.cardOpacity * 100);
  el("bgDim").value = Math.round(state.bgDim * 100);
  el("bgDimVal").textContent = Math.round(state.bgDim * 100);
  el("aiEndpoint").value = state.aiEndpoint;
  el("aiModel").value = state.aiModel;
  el("aiApiKey").value = state.aiApiKey;
  renderSavedThemes();
}

function renderSavedThemes() {
  const container = el("savedThemesList");
  container.innerHTML = "";
  (state.customThemes || []).forEach((theme, idx) => {
    const chip = document.createElement("div");
    chip.className = "theme-chip";
    chip.innerHTML = `
      <span class="swatch" style="background:${theme.colors.accent}"></span>
      <span>${theme.name}</span>
      <span class="del" title="Delete">&times;</span>
    `;
    chip.addEventListener("click", (e) => {
      if (e.target.classList.contains("del")) {
        state.customThemes.splice(idx, 1);
        saveAndPush();
        renderSavedThemes();
        return;
      }
      state.activeTheme = theme.name;
      state.colors = { ...theme.colors };
      syncInputs();
      saveAndPush();
    });
    container.appendChild(chip);
  });
}

function saveAndPush() {
  chrome.storage.local.set({ goSettings: state });
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]?.id) {
      chrome.tabs.sendMessage(tabs[0].id, { type: "GO_UPDATE_SETTINGS", settings: state });
    }
  });
}

chrome.storage.local.get(["goSettings"], (result) => {
  state = { ...DEFAULT_SETTINGS, ...(result.goSettings || {}) };
  state.colors = { ...DEFAULT_SETTINGS.colors, ...(state.colors || {}) };
  syncInputs();
});

// Event bindings
el("enabled").addEventListener("change", (e) => { state.enabled = e.target.checked; saveAndPush(); });
el("gmailLayout").addEventListener("change", (e) => { state.gmailLayout = e.target.checked; saveAndPush(); });

el("presetSelect").addEventListener("change", (e) => {
  const key = e.target.value;
  if (PRESETS[key]) {
    state.activeTheme = key;
    state.colors = { ...PRESETS[key] };
    syncInputs();
    saveAndPush();
  }
});

["colorBg", "colorSurface", "colorSurfaceAlt", "colorAccent", "colorText"].forEach((id) => {
  const map = {
    colorBg: "bg",
    colorSurface: "surface",
    colorSurfaceAlt: "surfaceAlt",
    colorAccent: "accent",
    colorText: "text"
  };
  el(id).addEventListener("input", (e) => {
    state.colors[map[id]] = e.target.value;
    state.activeTheme = "custom";
    saveAndPush();
  });
});

el("saveCustomThemeBtn").addEventListener("click", () => {
  const name = el("customThemeName").value.trim() || `Custom ${(state.customThemes?.length || 0) + 1}`;
  state.customThemes = state.customThemes || [];
  state.customThemes.push({ name, colors: { ...state.colors } });
  state.activeTheme = name;
  el("customThemeName").value = "";
  renderSavedThemes();
  saveAndPush();
});

el("bgImageUrl").addEventListener("input", (e) => {
  state.bgImage = e.target.value.trim();
  saveAndPush();
});

el("bgImageFile").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    state.bgImage = reader.result;
    saveAndPush();
  };
  reader.readAsDataURL(file);
});

el("clearBgBtn").addEventListener("click", () => {
  state.bgImage = "";
  el("bgImageUrl").value = "";
  el("bgImageFile").value = "";
  saveAndPush();
});

el("bgBlur").addEventListener("input", (e) => {
  state.bgBlur = Number(e.target.value);
  el("bgBlurVal").textContent = state.bgBlur;
  saveAndPush();
});

el("cardOpacity").addEventListener("input", (e) => {
  state.cardOpacity = Number(e.target.value) / 100;
  el("cardOpacityVal").textContent = e.target.value;
  saveAndPush();
});

el("bgDim").addEventListener("input", (e) => {
  state.bgDim = Number(e.target.value) / 100;
  el("bgDimVal").textContent = e.target.value;
  saveAndPush();
});

["aiEndpoint", "aiModel", "aiApiKey"].forEach((id) => {
  el(id).addEventListener("input", (e) => {
    state[id] = e.target.value;
    saveAndPush();
  });
});
