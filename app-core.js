// Shared UI logic for popup and side panel shells (see popup.html / sidepanel.html).
function detectUiShellFromPage() {
  const path =
    typeof location !== "undefined" && location.pathname ? location.pathname : "";
  if (/popup\.html$/i.test(path)) {
    return { mode: "popup", tabSync: false };
  }
  if (/sidepanel\.html$/i.test(path)) {
    return { mode: "sidepanel", tabSync: true };
  }
  return { mode: "sidepanel", tabSync: true };
}

const AFF_UI = Object.assign(
  detectUiShellFromPage(),
  typeof window !== "undefined" && window.AFF_UI ? window.AFF_UI : {}
);
const isPopupUi = AFF_UI.mode === "popup";

// ── Tab switching ─────────────────────────────

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".panel").forEach(p => p.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");
  });
});

// ── Helpers ───────────────────────────────────

function getActiveTab() {
  return new Promise((res) =>
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => res(tab))
  );
}

function getCurrentContextFormState() {
  const patternInput = document.getElementById("context-pattern-input");
  const matchModeInput = document.getElementById("context-match-mode");
  return {
    pattern: patternInput ? patternInput.value.trim() : "",
    matchMode: matchModeInput ? matchModeInput.value : ContextMatcher.MATCH_MODE.EXACT,
  };
}

function setCurrentContextFormState(pattern, matchMode) {
  const patternInput = document.getElementById("context-pattern-input");
  const matchModeInput = document.getElementById("context-match-mode");
  if (patternInput) patternInput.value = pattern || "";
  if (matchModeInput) matchModeInput.value = matchMode || ContextMatcher.MATCH_MODE.EXACT;
  if (patternInput) {
    patternInput.style.height = "auto";
    const nextHeight = Math.max(40, Math.min(patternInput.scrollHeight, 180));
    patternInput.style.height = `${nextHeight}px`;
  }
}

function showContextPatternError(message) {
  const errorEl = document.getElementById("context-pattern-error");
  if (!errorEl) return;
  if (!message) {
    errorEl.textContent = "";
    errorEl.style.display = "none";
    return;
  }
  errorEl.textContent = message;
  errorEl.style.display = "block";
}

function showStorageSaveError(message, useImportPanel) {
  const text =
    message || "Could not save configuration (storage limit). Try removing unused contexts.";
  if (useImportPanel) {
    showImportPatternError(text);
    return;
  }
  const toast = document.getElementById("saved-toast");
  if (!toast) return;
  const originalText = toast.textContent;
  const originalColor = toast.style.color;
  toast.textContent = text;
  toast.style.color = "#f97373";
  toast.classList.add("show");
  setTimeout(() => {
    toast.classList.remove("show");
    toast.textContent = originalText;
    toast.style.color = originalColor || "";
  }, 3500);
}

async function sendToContent(msg) {
  const tab = await getActiveTab();
  return new Promise((res) =>
    chrome.tabs.sendMessage(tab.id, msg, (resp) => res(resp))
  );
}

// Set version badge from manifest version
(function updateVersionBadge() {
  try {
    const manifest = chrome.runtime && chrome.runtime.getManifest
      ? chrome.runtime.getManifest()
      : null;
    const badge = document.querySelector(".badge");
    if (badge && manifest && manifest.version) {
      badge.textContent = `v${manifest.version}`;
    }
  } catch (_e) {
    // Ignore; badge will just keep its static text.
  }
})();

let lastFocusedTemplateInput = null;
let customVarsCache = [];
let varSuggestBox = null;
let currentActiveRuleRow = null;
let lastSavedStateToken = null;
let isReorderMode = false;
let activeTabUrl = "";
let activeContextEntryId = null;

const DEFAULT_CUSTOM_VARS = [
  { key: "randomFirstName", type: "randomFirstName", value: "" },
  { key: "randomLastName", type: "randomLastName", value: "" },
  { key: "timestamp", type: "timestamp", value: "" },
  { key: "addressLocale", type: "addressLocale", value: "random" },
  { key: "addressStreet", type: "randomAddressStreet", value: "" },
  { key: "addressCity", type: "randomAddressCity", value: "" },
  { key: "addressRegion", type: "randomAddressRegion", value: "" },
  { key: "addressPostal", type: "randomAddressPostal", value: "" },
  { key: "addressCountry", type: "randomAddressCountry", value: "" },
];

const CUSTOM_VAR_TYPE_OPTIONS = [
  ["manual", "Manual value"],
  ["randomFirstName", "Random first name"],
  ["randomLastName", "Random last name"],
  ["timestamp", "Timestamp"],
  ["addressLocale", "Address locale"],
  ["randomAddressStreet", "Random address — street"],
  ["randomAddressCity", "Random address — city"],
  ["randomAddressRegion", "Random address — region / state"],
  ["randomAddressPostal", "Random address — postal / ZIP"],
  ["randomAddressCountry", "Random address — country"],
];

function customVarTypeSelectHtml() {
  return CUSTOM_VAR_TYPE_OPTIONS.map(
    ([value, label]) => `<option value="${value}">${label}</option>`
  ).join("");
}

function customVarTypeLabel(type) {
  const match = CUSTOM_VAR_TYPE_OPTIONS.find(([value]) => value === type);
  return match ? match[1] : "Manual value";
}

const AddressProfilesUi =
  typeof AddressProfiles !== "undefined" ? AddressProfiles : null;

function sanitizeAddressLocaleValue(value) {
  if (AddressProfilesUi && AddressProfilesUi.sanitizeAddressLocaleStoredValue) {
    return AddressProfilesUi.sanitizeAddressLocaleStoredValue(value);
  }
  const raw = String(value ?? "").trim();
  if (!raw || raw.toLowerCase() === "random") {
    return { value: "random", migrated: false };
  }
  const upper = raw.toUpperCase();
  if (["US", "BY", "PL"].includes(upper)) {
    return { value: upper, migrated: false };
  }
  return { value: "random", migrated: true, previous: raw };
}

function addressLocaleOptionsHtml(selected) {
  const choices =
    AddressProfilesUi && AddressProfilesUi.ADDRESS_LOCALE_UI_CHOICES
      ? AddressProfilesUi.ADDRESS_LOCALE_UI_CHOICES
      : [
          ["random", "Random locale"],
          ["US", "United States (US)"],
          ["BY", "Belarus (BY)"],
          ["PL", "Poland (PL)"],
        ];
  const target = selected || "random";
  return choices
    .map(
      ([value, label]) =>
        `<option value="${value}"${value === target ? " selected" : ""}>${label}</option>`
    )
    .join("");
}

function customVarShowsValueInput(type) {
  return type === "manual" || type === "addressLocale";
}

function customVarValuePlaceholder(type) {
  return "Manual value (for Manual type)";
}

function getCustomVarRowStoredValue(row) {
  if (!row) return "";
  const typeEl = row.querySelector(".custom-var-type");
  const type = typeEl ? typeEl.value : "";
  if (type === "addressLocale") {
    const localeEl = row.querySelector(".custom-var-locale-value");
    return localeEl ? localeEl.value || "random" : "random";
  }
  const valueEl = row.querySelector(".custom-var-value");
  return valueEl ? valueEl.value.trim() : "";
}

function bindCustomVarTypeValueControls(typeSelect, valueInput, localeSelect, valueLabel) {
  const sync = () => {
    const t = typeSelect.value;
    const showManual = t === "manual";
    const showLocale = t === "addressLocale";
    if (valueInput) {
      valueInput.style.display = showManual ? "block" : "none";
    }
    if (localeSelect) {
      localeSelect.style.display = showLocale ? "block" : "none";
    }
    if (valueLabel) {
      const show = showManual || showLocale;
      valueLabel.style.display = show ? "flex" : "none";
      if (showLocale) {
        valueLabel.textContent = "Locale";
        if (localeSelect) {
          valueLabel.htmlFor = localeSelect.id;
        }
      } else if (showManual) {
        valueLabel.textContent = "Value";
        if (valueInput) {
          valueLabel.htmlFor = valueInput.id;
        }
      }
    }
  };
  typeSelect.addEventListener("change", sync);
  sync();
  return sync;
}

const ADDRESS_LOCALE_MIGRATE_HINT_ID = "address-locale-migrate-hint";

function setAddressLocaleMigrateHint(show, message) {
  const migrateHint = document.getElementById(ADDRESS_LOCALE_MIGRATE_HINT_ID);
  const barSelect = document.getElementById("address-locale-select");
  if (!migrateHint) return;
  if (show && message) {
    migrateHint.textContent = message;
    migrateHint.style.display = "";
    if (barSelect) {
      barSelect.setAttribute("aria-describedby", ADDRESS_LOCALE_MIGRATE_HINT_ID);
    }
  } else {
    migrateHint.textContent = "";
    migrateHint.style.display = "none";
    if (barSelect) {
      barSelect.removeAttribute("aria-describedby");
    }
  }
}

function formatAddressLocaleMigrateMessage(previous) {
  return `Invalid stored locale “${previous}” was reset to Random.`;
}

function syncAddressLocaleBarFromVars(mergedVars) {
  const barSelect = document.getElementById("address-locale-select");
  if (!barSelect) return;
  const localeVar =
    (mergedVars || []).find((v) => v && v.key === "addressLocale") ||
    DEFAULT_CUSTOM_VARS.find((v) => v.key === "addressLocale");
  const raw = localeVar && localeVar.value != null ? localeVar.value : "random";
  const { value, migrated, previous } = sanitizeAddressLocaleValue(raw);
  barSelect.innerHTML = addressLocaleOptionsHtml(value);
  barSelect.value = value;
  if (migrated && previous) {
    setAddressLocaleMigrateHint(true, formatAddressLocaleMigrateMessage(previous));
  } else {
    setAddressLocaleMigrateHint(false);
  }
}

function sanitizeCustomVarsList(vars) {
  return (Array.isArray(vars) ? vars : []).map((v) => {
    if (!v || v.type !== "addressLocale") return v;
    const { value } = sanitizeAddressLocaleValue(v.value);
    return { ...v, value };
  });
}

function mergeAddressLocaleFromBar(vars) {
  const list = Array.isArray(vars) ? vars.slice() : [];
  const barSelect = document.getElementById("address-locale-select");
  const barValue = barSelect && barSelect.value ? barSelect.value : "random";
  const existingIdx = list.findIndex((v) => v && v.key === "addressLocale");
  const entry = { key: "addressLocale", type: "addressLocale", value: barValue };
  if (existingIdx >= 0) {
    list[existingIdx] = { ...list[existingIdx], ...entry };
  } else {
    list.push(entry);
  }
  return list;
}

function hideAllOptionMenus() {
  const menus = document.querySelectorAll(".options-menu");
  menus.forEach((m) => {
    m.style.display = "none";
  });
}

function setReorderMode(on) {
  isReorderMode = !!on;
  const body = document.body;
  if (body) {
    body.classList.toggle("reorder-mode", isReorderMode);
  }

  const addBtn = document.getElementById("add-custom-rule-btn");
  if (addBtn) addBtn.style.display = isReorderMode ? "none" : "";

  const varsTitle = document.getElementById("section-custom-vars-title");
  const varsBody = document.getElementById("custom-vars-body");
  if (varsTitle) varsTitle.style.display = isReorderMode ? "none" : "";
  if (varsBody) {
    // Keep vars collapsed semantics simple: hide entire group while reordering.
    varsBody.style.display = isReorderMode ? "none" : varsBody.style.display;
  }

  const rows = document.querySelectorAll(".custom-rule");
  rows.forEach((row) => {
    const handle = row.querySelector(".options-handle");
    if (handle) {
      handle.draggable = isReorderMode;
    }
  });
}

function getDragAfterElement(container, y) {
  const elements = Array.from(
    container.querySelectorAll(".custom-rule:not(.dragging)")
  );
  let closest = { offset: Number.NEGATIVE_INFINITY, element: null };

  elements.forEach((el) => {
    const box = el.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) {
      closest = { offset, element: el };
    }
  });

  return closest.element;
}

function createCustomRuleRow(rule, container) {
  const wrap = document.createElement("div");
  wrap.className = "config-group custom-rule";
  wrap.style.position = "relative";
  wrap.draggable = true;

  const mode = rule.mode === "select" ? "select" : "type";
  wrap.dataset.mode = mode;
  wrap.dataset.active = "false";
  wrap.classList.add("custom-rule-inactive");

  const selectorInput = document.createElement("input");
  selectorInput.className = "config-input custom-selector";
  selectorInput.placeholder = "CSS selector (e.g. [data-automation-id='userName'] input)";
  selectorInput.value = rule.selector || "";
  selectorInput.style.width = "calc(100% - 30px)";

  const valueInput = document.createElement("input");
  valueInput.className = "config-input custom-value";
  valueInput.style.marginTop = "6px";
  valueInput.placeholder = "Value template";
  valueInput.value = rule.valueTemplate || "";
  valueInput.style.width = "calc(100% - 30px)";

  const errorDiv = document.createElement("div");
  errorDiv.className = "selector-error";
  errorDiv.style.marginTop = "4px";
  errorDiv.style.fontSize = "11px";
  errorDiv.style.color = "#f97373";
  errorDiv.style.display = "none";

  const modeBtn = document.createElement("button");
  modeBtn.type = "button";
  modeBtn.className = "selector-mode-btn";
  modeBtn.style.position = "absolute";
  modeBtn.style.top = "28px";
  modeBtn.style.right = "4px";
  modeBtn.style.width = "20px";
  modeBtn.style.height = "20px";
  modeBtn.style.borderRadius = "50%";
  modeBtn.style.border = "1px solid var(--border)";
  modeBtn.style.background = "transparent";
  modeBtn.style.color = "var(--muted)";
  modeBtn.style.cursor = "pointer";
  modeBtn.style.display = "flex";
  modeBtn.style.alignItems = "center";
  modeBtn.style.justifyContent = "center";

  const applyModeState = (m) => {
    wrap.dataset.mode = m;
    if (m === "select") {
      modeBtn.textContent = "▾";
      modeBtn.title = "Mode: select from dropdown";
    } else {
      modeBtn.textContent = "✎";
      modeBtn.title = "Mode: type into input";
    }
  };
  applyModeState(mode);

  modeBtn.addEventListener("click", () => {
    const current = wrap.dataset.mode === "select" ? "select" : "type";
    const next = current === "type" ? "select" : "type";
    applyModeState(next);
  });

  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.textContent = "⋮";
  moreBtn.title = "Options";
  moreBtn.classList.add("options-handle");
  moreBtn.style.position = "absolute";
  moreBtn.style.top = "4px";
  moreBtn.style.right = "4px";
  moreBtn.style.width = "20px";
  moreBtn.style.height = "20px";
  moreBtn.style.borderRadius = "50%";
  moreBtn.style.border = "1px solid var(--border)";
  moreBtn.style.background = "transparent";
  moreBtn.style.color = "var(--muted)";
  moreBtn.style.cursor = "pointer";
  moreBtn.style.display = "flex";
  moreBtn.style.alignItems = "center";
  moreBtn.style.justifyContent = "center";

  const menu = document.createElement("div");
  menu.className = "options-menu";
  menu.style.position = "absolute";
  menu.style.top = "4px";
  menu.style.right = "24px";
  menu.style.marginTop = "0";
  menu.style.zIndex = "50";
  menu.style.background = "#1a1a2e";
  menu.style.border = "1px solid var(--border)";
  menu.style.borderRadius = "6px";
  menu.style.padding = "4px 0";
  menu.style.fontSize = "11px";
  menu.style.minWidth = "80px";
  menu.style.boxShadow = "0 8px 24px rgba(0,0,0,0.4)";
  menu.style.display = "none";

  const editItem = document.createElement("div");
  editItem.textContent = "Edit";
  editItem.style.padding = "4px 10px";
  editItem.style.cursor = "pointer";
  editItem.addEventListener("mouseenter", () => {
    editItem.style.background = "rgba(255,255,255,0.06)";
  });
  editItem.addEventListener("mouseleave", () => {
    editItem.style.background = "transparent";
  });
  editItem.addEventListener("click", () => {
    setActiveRuleRow(wrap);
    menu.style.display = "none";
    selectorInput.focus();
  });

  const duplicateItem = document.createElement("div");
  duplicateItem.textContent = "Duplicate";
  duplicateItem.style.padding = "4px 10px";
  duplicateItem.style.cursor = "pointer";
  duplicateItem.addEventListener("mouseenter", () => {
    duplicateItem.style.background = "rgba(255,255,255,0.06)";
  });
  duplicateItem.addEventListener("mouseleave", () => {
    duplicateItem.style.background = "transparent";
  });
  duplicateItem.addEventListener("click", () => {
    const newRule = {
      selector: selectorInput.value,
      valueTemplate: valueInput.value,
      mode: wrap.dataset.mode || "type",
    };
    const newRow = createCustomRuleRow(newRule, container);
    container.insertBefore(newRow, wrap.nextSibling);
    menu.style.display = "none";
    saveCustomSetup(false);
  });

  const verifyItem = document.createElement("div");
  verifyItem.textContent = "Verify";
  verifyItem.style.padding = "4px 10px";
  verifyItem.style.cursor = "pointer";
  verifyItem.addEventListener("mouseenter", () => {
    verifyItem.style.background = "rgba(255,255,255,0.06)";
  });
  verifyItem.addEventListener("mouseleave", () => {
    verifyItem.style.background = "transparent";
  });
  verifyItem.addEventListener("click", () => {
    verifySelectorField(selectorInput, errorDiv);
    menu.style.display = "none";
  });

  const reorderItem = document.createElement("div");
  reorderItem.textContent = "Reorder";
  reorderItem.style.padding = "4px 10px";
  reorderItem.style.cursor = "pointer";
  reorderItem.addEventListener("mouseenter", () => {
    reorderItem.style.background = "rgba(255,255,255,0.06)";
  });
  reorderItem.addEventListener("mouseleave", () => {
    reorderItem.style.background = "transparent";
  });
  reorderItem.addEventListener("click", () => {
    setReorderMode(true);
    menu.style.display = "none";
  });

  const deleteItem = document.createElement("div");
  deleteItem.textContent = "Delete";
  deleteItem.style.padding = "4px 10px";
  deleteItem.style.cursor = "pointer";
  deleteItem.style.color = "#f97373";
  deleteItem.addEventListener("mouseenter", () => {
    deleteItem.style.background = "rgba(255,255,255,0.06)";
  });
  deleteItem.addEventListener("mouseleave", () => {
    deleteItem.style.background = "transparent";
  });
  deleteItem.addEventListener("click", () => {
    wrap.remove();
    menu.style.display = "none";
    saveCustomSetup(false);
  });

  menu.appendChild(editItem);
  menu.appendChild(reorderItem);
  menu.appendChild(duplicateItem);
  menu.appendChild(verifyItem);
  menu.appendChild(deleteItem);

  moreBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (isReorderMode) {
      // In reorder mode this acts purely as a drag handle.
      return;
    }
    const willOpen = menu.style.display === "none" || menu.style.display === "";
    hideAllOptionMenus();
    if (willOpen) menu.style.display = "block";
  });

  wrap.appendChild(selectorInput);
  wrap.appendChild(valueInput);
  wrap.appendChild(errorDiv);
  wrap.appendChild(modeBtn);
  wrap.appendChild(moreBtn);
  wrap.appendChild(menu);

  // Drag-and-drop reordering (activated only in reorder mode)
  wrap.addEventListener("dragstart", (e) => {
    if (!isReorderMode) {
      e.preventDefault();
      return;
    }
    const handle = wrap.querySelector(".options-handle");
    if (handle && !handle.contains(e.target)) {
      e.preventDefault();
      return;
    }
    wrap.classList.add("dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", "");
    }
  });

  wrap.addEventListener("dragend", () => {
    wrap.classList.remove("dragging");
    const parent = wrap.parentElement;
    if (parent) {
      parent
        .querySelectorAll(".custom-rule.drop-before")
        .forEach((el) => el.classList.remove("drop-before"));
    }
  });

  if (container && !container.dataset.dndBound) {
    container.dataset.dndBound = "true";
    container.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (!isReorderMode) return;
      const dragging = container.querySelector(".custom-rule.dragging");
      if (!dragging) return;
      const afterElement = getDragAfterElement(container, e.clientY);
      container
        .querySelectorAll(".custom-rule.drop-before")
        .forEach((el) => el.classList.remove("drop-before"));
      if (!afterElement) {
        container.appendChild(dragging);
      } else {
        afterElement.classList.add("drop-before");
        container.insertBefore(dragging, afterElement);
      }
    });
  }

  return wrap;
}

function expandCustomRulesSection() {
  const body = document.getElementById("custom-rules-body");
  const indicator = document.getElementById("toggle-custom-rules-indicator");
  if (!body || !indicator) return;
  body.style.display = "";
  indicator.textContent = "▾";
}

function clearActiveRuleRow() {
  const rows = document.querySelectorAll(".custom-rule");
  rows.forEach((row) => {
    row.dataset.active = "false";
    row.classList.remove("custom-rule-active");
    row.classList.add("custom-rule-inactive");
    const sel = row.querySelector(".custom-selector");
    const val = row.querySelector(".custom-value");
    const modeBtn = row.querySelector(".selector-mode-btn");
    if (sel) sel.setAttribute("readonly", "readonly");
    if (val) val.style.display = "none";
    if (modeBtn) modeBtn.style.display = "none";
  });
  currentActiveRuleRow = null;
}

function setActiveRuleRow(row) {
  if (!row) {
    clearActiveRuleRow();
    return;
  }
  const rows = document.querySelectorAll(".custom-rule");
  rows.forEach((r) => {
    const isActive = r === row;
    r.dataset.active = isActive ? "true" : "false";
    if (isActive) {
      r.classList.add("custom-rule-active");
      r.classList.remove("custom-rule-inactive");
    } else {
      r.classList.remove("custom-rule-active");
      r.classList.add("custom-rule-inactive");
    }
    const sel = r.querySelector(".custom-selector");
    const val = r.querySelector(".custom-value");
    const modeBtn = r.querySelector(".selector-mode-btn");
    if (sel) {
      if (isActive) sel.removeAttribute("readonly");
      else sel.setAttribute("readonly", "readonly");
    }
    if (val) {
      if (isActive) val.style.display = "";
      else val.style.display = "none";
    }
    if (modeBtn) {
      if (isActive) modeBtn.style.display = "flex";
      else modeBtn.style.display = "none";
    }
  });
  currentActiveRuleRow = row;
}

function renderCustomRules(rules) {
  const container = document.getElementById("custom-rules-container");
  if (!container) return;

  container.innerHTML = "";

  if (!rules || rules.length === 0) {
    rules = [{ selector: "", valueTemplate: "", mode: "type" }];
  }

  const createRuleRow = (rule) => {
    const wrap = document.createElement("div");
    wrap.className = "config-group custom-rule";
    wrap.style.position = "relative";

    const mode = rule.mode === "select" ? "select" : "type";
    wrap.dataset.mode = mode;
    wrap.dataset.active = "false";
    wrap.classList.add("custom-rule-inactive");

    const selectorInput = document.createElement("input");
    selectorInput.className = "config-input custom-selector";
    selectorInput.placeholder = "CSS selector (e.g. [data-automation-id='userName'] input)";
    selectorInput.value = rule.selector || "";
    selectorInput.style.width = "calc(100% - 30px)";

    const valueInput = document.createElement("input");
    valueInput.className = "config-input custom-value";
    valueInput.style.marginTop = "6px";
    valueInput.placeholder = "Value template";
    valueInput.value = rule.valueTemplate || "";
    valueInput.style.width = "calc(100% - 30px)";

    const errorDiv = document.createElement("div");
    errorDiv.className = "selector-error";
    errorDiv.style.marginTop = "4px";
    errorDiv.style.fontSize = "11px";
    errorDiv.style.color = "#f97373";
    errorDiv.style.display = "none";

    const modeBtn = document.createElement("button");
    modeBtn.type = "button";
    modeBtn.className = "selector-mode-btn";
    modeBtn.style.position = "absolute";
    modeBtn.style.top = "28px";
    modeBtn.style.right = "4px";
    modeBtn.style.width = "20px";
    modeBtn.style.height = "20px";
    modeBtn.style.borderRadius = "50%";
    modeBtn.style.border = "1px solid var(--border)";
    modeBtn.style.background = "transparent";
    modeBtn.style.color = "var(--muted)";
    modeBtn.style.cursor = "pointer";
    modeBtn.style.display = "flex";
    modeBtn.style.alignItems = "center";
    modeBtn.style.justifyContent = "center";

    const applyModeState = (m) => {
      wrap.dataset.mode = m;
      if (m === "select") {
        modeBtn.textContent = "▾";
        modeBtn.title = "Mode: select from dropdown";
      } else {
        modeBtn.textContent = "✎";
        modeBtn.title = "Mode: type into input";
      }
    };
    applyModeState(mode);

    modeBtn.addEventListener("click", () => {
      const current = wrap.dataset.mode === "select" ? "select" : "type";
      const next = current === "type" ? "select" : "type";
      applyModeState(next);
    });

    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.textContent = "⋮";
    moreBtn.title = "Options";
    moreBtn.style.position = "absolute";
    moreBtn.style.top = "4px";
    moreBtn.style.right = "4px";
    moreBtn.style.width = "20px";
    moreBtn.style.height = "20px";
    moreBtn.style.borderRadius = "50%";
    moreBtn.style.border = "1px solid var(--border)";
    moreBtn.style.background = "transparent";
    moreBtn.style.color = "var(--muted)";
    moreBtn.style.cursor = "pointer";
    moreBtn.style.display = "flex";
    moreBtn.style.alignItems = "center";
    moreBtn.style.justifyContent = "center";

    const menu = document.createElement("div");
    menu.className = "options-menu";
    menu.style.position = "absolute";
    menu.style.top = "4px";
    menu.style.right = "24px";
    menu.style.marginTop = "0";
    menu.style.zIndex = "50";
    menu.style.background = "#1a1a2e";
    menu.style.border = "1px solid var(--border)";
    menu.style.borderRadius = "6px";
    menu.style.padding = "4px 0";
    menu.style.fontSize = "11px";
    menu.style.minWidth = "80px";
    menu.style.boxShadow = "0 8px 24px rgba(0,0,0,0.4)";
    menu.style.display = "none";

    const editItem = document.createElement("div");
    editItem.textContent = "Edit";
    editItem.style.padding = "4px 10px";
    editItem.style.cursor = "pointer";
    editItem.addEventListener("mouseenter", () => {
      editItem.style.background = "rgba(255,255,255,0.06)";
    });
    editItem.addEventListener("mouseleave", () => {
      editItem.style.background = "transparent";
    });
    editItem.addEventListener("click", () => {
      setActiveRuleRow(wrap);
      menu.style.display = "none";
      selectorInput.focus();
    });

    const duplicateItem = document.createElement("div");
    duplicateItem.textContent = "Duplicate";
    duplicateItem.style.padding = "4px 10px";
    duplicateItem.style.cursor = "pointer";
    duplicateItem.addEventListener("mouseenter", () => {
      duplicateItem.style.background = "rgba(255,255,255,0.06)";
    });
    duplicateItem.addEventListener("mouseleave", () => {
      duplicateItem.style.background = "transparent";
    });
    duplicateItem.addEventListener("click", () => {
      const newRule = {
        selector: selectorInput.value,
        valueTemplate: valueInput.value,
        mode: wrap.dataset.mode || "type",
      };
      const newRow = createRuleRow(newRule);
      container.insertBefore(newRow, wrap.nextSibling);
      menu.style.display = "none";
      saveCustomSetup(false);
    });

    const verifyItem = document.createElement("div");
    verifyItem.textContent = "Verify";
    verifyItem.style.padding = "4px 10px";
    verifyItem.style.cursor = "pointer";
    verifyItem.addEventListener("mouseenter", () => {
      verifyItem.style.background = "rgba(255,255,255,0.06)";
    });
    verifyItem.addEventListener("mouseleave", () => {
      verifyItem.style.background = "transparent";
    });
    verifyItem.addEventListener("click", () => {
      verifySelectorField(selectorInput, errorDiv);
      menu.style.display = "none";
    });

    const deleteItem = document.createElement("div");
    deleteItem.textContent = "Delete";
    deleteItem.style.padding = "4px 10px";
    deleteItem.style.cursor = "pointer";
    deleteItem.style.color = "#f97373";
    deleteItem.addEventListener("mouseenter", () => {
      deleteItem.style.background = "rgba(255,255,255,0.06)";
    });
    deleteItem.addEventListener("mouseleave", () => {
      deleteItem.style.background = "transparent";
    });
    deleteItem.addEventListener("click", () => {
      wrap.remove();
      menu.style.display = "none";
      saveCustomSetup(false);
    });

    menu.appendChild(editItem);
    menu.appendChild(duplicateItem);
    menu.appendChild(verifyItem);
    menu.appendChild(deleteItem);

    moreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = menu.style.display === "none" || menu.style.display === "";
      hideAllOptionMenus();
      if (willOpen) menu.style.display = "block";
    });

    wrap.appendChild(selectorInput);
    wrap.appendChild(valueInput);
    wrap.appendChild(errorDiv);
    wrap.appendChild(modeBtn);
    wrap.appendChild(moreBtn);
    wrap.appendChild(menu);
    return wrap;
  };

  rules.forEach((rule) => {
    const row = createRuleRow(rule);
    container.appendChild(row);
  });
  // All rows start inactive; user must activate via Edit or Fields tab.
  clearActiveRuleRow();
}

function renderCustomVars(vars) {
  const container = document.getElementById("custom-vars-container");
  const pills = document.getElementById("custom-vars-pills");
  if (!container) return;

  const userVars = Array.isArray(vars) ? vars : [];
  let addressLocaleMigratePrevious = null;
  const normalizedUserVars = userVars.map((v) => {
    if (!v || v.type !== "addressLocale") return v;
    const { value, migrated, previous } = sanitizeAddressLocaleValue(v.value);
    if (migrated && previous) {
      addressLocaleMigratePrevious = previous;
    }
    if (!migrated && v.value === value) return v;
    return { ...v, value };
  });

  container.innerHTML = "";
  if (pills) pills.innerHTML = "";

  // Merge built-in vars with user-defined ones for suggestions (user vars override by key)
  const mergedByKey = {};
  DEFAULT_CUSTOM_VARS.forEach((v) => {
    if (v && v.key) mergedByKey[v.key] = { ...v };
  });
  normalizedUserVars.forEach((v) => {
    if (v && v.key) mergedByKey[v.key] = { ...v };
  });

  const baseMerged = Object.values(mergedByKey);
  syncAddressLocaleBarFromVars(baseMerged);
  const mergedVars = mergeAddressLocaleFromBar(baseMerged);
  customVarsCache = mergedVars;
  if (addressLocaleMigratePrevious) {
    setAddressLocaleMigrateHint(
      true,
      formatAddressLocaleMigrateMessage(addressLocaleMigratePrevious)
    );
  }

  const typeLabel = customVarTypeLabel;

  // Rows: only user-defined vars (no defaults here)
  const rowsToRender = normalizedUserVars.length
    ? normalizedUserVars
    : [{ key: "", type: "manual", value: "" }];

  rowsToRender.forEach((v, rowIndex) => {
    const wrap = document.createElement("div");
    wrap.className = "config-group custom-var";
    wrap.style.position = "relative";

    const nameInput = document.createElement("input");
    nameInput.className = "config-input custom-var-key";
    nameInput.placeholder = "Variable name (e.g. userId)";
    nameInput.value = v.key || "";
    nameInput.style.width = "calc(100% - 28px)";

    const typeSelect = document.createElement("select");
    typeSelect.className = "config-input custom-var-type";
    typeSelect.innerHTML = customVarTypeSelectHtml();
    typeSelect.value = v.type || "manual";
    typeSelect.style.marginTop = "6px";
    typeSelect.style.width = "calc(100% - 28px)";

    const valueLabel = document.createElement("label");
    valueLabel.className = "config-label custom-var-value-label";
    valueLabel.style.marginTop = "6px";

    const valueInput = document.createElement("input");
    valueInput.className = "config-input custom-var-value";
    valueInput.id = `custom-var-value-${rowIndex}`;
    valueInput.placeholder = customVarValuePlaceholder(v.type || "manual");
    valueInput.style.marginTop = "6px";
    valueInput.value = v.type === "addressLocale" ? "" : v.value || "";
    valueInput.style.width = "calc(100% - 28px)";

    const localeSanitized = sanitizeAddressLocaleValue(
      v.type === "addressLocale" ? v.value : "random"
    );
    const localeSelect = document.createElement("select");
    localeSelect.className = "config-input custom-var-locale-value";
    localeSelect.id = `custom-var-locale-${rowIndex}`;
    localeSelect.setAttribute("aria-label", "Address locale");
    localeSelect.style.marginTop = "6px";
    localeSelect.style.width = "calc(100% - 28px)";
    localeSelect.innerHTML = addressLocaleOptionsHtml(localeSanitized.value);
    localeSelect.value = localeSanitized.value;
    localeSelect.addEventListener("change", () => {
      if (nameInput.value.trim() === "addressLocale") {
        const bar = document.getElementById("address-locale-select");
        if (bar) bar.value = localeSelect.value;
      }
    });

    bindCustomVarTypeValueControls(typeSelect, valueInput, localeSelect, valueLabel);

    const valueError = document.createElement("div");
    valueError.className = "custom-var-error";
    valueError.style.marginTop = "4px";
    valueError.style.fontSize = "11px";
    valueError.style.color = "#f97373";
    valueError.style.display = "none";

    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.textContent = "⋮";
    moreBtn.title = "Options";
    moreBtn.style.position = "absolute";
    moreBtn.style.top = "4px";
    moreBtn.style.right = "4px";
    moreBtn.style.padding = "2px 4px";
    moreBtn.style.borderRadius = "999px";
    moreBtn.style.border = "none";
    moreBtn.style.background = "transparent";
    moreBtn.style.color = "var(--muted)";
    moreBtn.style.cursor = "pointer";

    const menu = document.createElement("div");
    menu.className = "options-menu";
    menu.style.position = "absolute";
    menu.style.top = "4px";
    menu.style.right = "24px";
    menu.style.marginTop = "0";
    menu.style.background = "#1a1a2e";
    menu.style.border = "1px solid var(--border)";
    menu.style.borderRadius = "6px";
    menu.style.padding = "4px 0";
    menu.style.fontSize = "11px";
    menu.style.minWidth = "80px";
    menu.style.boxShadow = "0 8px 24px rgba(0,0,0,0.4)";
    menu.style.display = "none";

    const duplicateItem = document.createElement("div");
    duplicateItem.textContent = "Duplicate";
    duplicateItem.style.padding = "4px 10px";
    duplicateItem.style.cursor = "pointer";
    duplicateItem.addEventListener("mouseenter", () => {
      duplicateItem.style.background = "rgba(255,255,255,0.06)";
    });
    duplicateItem.addEventListener("mouseleave", () => {
      duplicateItem.style.background = "transparent";
    });
    duplicateItem.addEventListener("click", () => {
      const container = document.getElementById("custom-vars-container");
      if (!container) return;
      const cloneWrap = document.createElement("div");
      cloneWrap.className = "config-group custom-var";
      cloneWrap.style.position = "relative";

      const keyInput = document.createElement("input");
      keyInput.className = "config-input custom-var-key";
      keyInput.placeholder = nameInput.placeholder;
      keyInput.value = nameInput.value;
      keyInput.style.width = "calc(100% - 28px)";

      const typeSel = document.createElement("select");
      typeSel.className = "config-input custom-var-type";
      typeSel.innerHTML = typeSelect.innerHTML;
      typeSel.value = typeSelect.value;
      typeSel.style.marginTop = "6px";
      typeSel.style.width = "calc(100% - 28px)";

      const valLabel = document.createElement("label");
      valLabel.className = "config-label custom-var-value-label";
      valLabel.style.marginTop = "6px";

      const valInput = document.createElement("input");
      valInput.className = "config-input custom-var-value";
      valInput.placeholder = valueInput.placeholder;
      valInput.value = valueInput.value;
      valInput.style.marginTop = "6px";
      valInput.style.width = "calc(100% - 28px)";

      const localeSel = document.createElement("select");
      localeSel.className = "config-input custom-var-locale-value";
      localeSel.setAttribute("aria-label", "Address locale");
      localeSel.style.marginTop = "6px";
      localeSel.style.width = "calc(100% - 28px)";
      localeSel.innerHTML = localeSelect.innerHTML;
      localeSel.value = localeSelect.value;

      bindCustomVarTypeValueControls(typeSel, valInput, localeSel, valLabel);

      const errDiv = document.createElement("div");
      errDiv.className = "custom-var-error";
      errDiv.style.marginTop = "4px";
      errDiv.style.fontSize = "11px";
      errDiv.style.color = "#f97373";
      errDiv.style.display = "none";

      const more2 = moreBtn.cloneNode(true);
      const menu2 = menu.cloneNode(false);
      menu2.className = "options-menu";
      menu2.style.display = "none";

      const dup2 = duplicateItem.cloneNode(true);

      const del2 = document.createElement("div");
      del2.textContent = "Delete";
      del2.style.padding = "4px 10px";
      del2.style.cursor = "pointer";
      del2.style.color = "#f97373";
      del2.addEventListener("mouseenter", () => {
        del2.style.background = "rgba(255,255,255,0.06)";
      });
      del2.addEventListener("mouseleave", () => {
        del2.style.background = "transparent";
      });
      del2.addEventListener("click", () => {
        cloneWrap.remove();
        menu2.style.display = "none";
        saveCustomSetup(false);
      });

      menu2.appendChild(dup2);
      menu2.appendChild(del2);

      more2.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = menu2.style.display === "none" || menu2.style.display === "";
        hideAllOptionMenus();
        if (willOpen) menu2.style.display = "block";
      });

      cloneWrap.appendChild(keyInput);
      cloneWrap.appendChild(typeSel);
      cloneWrap.appendChild(valLabel);
      cloneWrap.appendChild(valInput);
      cloneWrap.appendChild(localeSel);
      cloneWrap.appendChild(errDiv);
      cloneWrap.appendChild(more2);
      cloneWrap.appendChild(menu2);
      container.insertBefore(cloneWrap, wrap.nextSibling);
      menu.style.display = "none";
      saveCustomSetup(false);
    });

    const deleteItem = document.createElement("div");
    deleteItem.textContent = "Delete";
    deleteItem.style.padding = "4px 10px";
    deleteItem.style.cursor = "pointer";
    deleteItem.style.color = "#f97373";
    deleteItem.addEventListener("mouseenter", () => {
      deleteItem.style.background = "rgba(255,255,255,0.06)";
    });
    deleteItem.addEventListener("mouseleave", () => {
      deleteItem.style.background = "transparent";
    });
    deleteItem.addEventListener("click", () => {
      wrap.remove();
      menu.style.display = "none";
      saveCustomSetup(false);
    });

    menu.appendChild(duplicateItem);
    menu.appendChild(deleteItem);

    moreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = menu.style.display === "none" || menu.style.display === "";
      hideAllOptionMenus();
      if (willOpen) menu.style.display = "block";
    });

    wrap.appendChild(nameInput);
    wrap.appendChild(typeSelect);
    wrap.appendChild(valueLabel);
    wrap.appendChild(valueInput);
    wrap.appendChild(localeSelect);
    wrap.appendChild(valueError);
    wrap.appendChild(moreBtn);
    wrap.appendChild(menu);
    container.appendChild(wrap);

  });

  // Pills: all vars (defaults + custom), shown below fields
  if (pills) {
    mergedVars.forEach((v) => {
      const key = (v.key || "").trim();
      if (!key) return;
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "save-btn";
      pill.style.padding = "4px 8px";
      pill.style.fontSize = "10px";
      pill.style.borderRadius = "999px";
      pill.style.borderColor = "var(--border)";
      pill.textContent = key;
      pill.title = `{{${key}}} — ${typeLabel(v.type || "manual")}`;
      pill.addEventListener("click", () => {
        if (!lastFocusedTemplateInput) return;
        const input = lastFocusedTemplateInput;
        const start = input.selectionStart || input.value.length;
        const end = input.selectionEnd || input.value.length;
        const before = input.value.slice(0, start);
        const after = input.value.slice(end);
        const insert = `{{${key}}}`;
        input.value = `${before}${insert}${after}`;
        const caret = start + insert.length;
        input.focus();
        input.setSelectionRange(caret, caret);
      });
      pills.appendChild(pill);
    });
  }
}

// ── Fill button ───────────────────────────────

document.getElementById("fill-btn")?.addEventListener("click", async () => {
  const btn = document.getElementById("fill-btn");
  btn.disabled = true;
  btn.textContent = "Filling…";

  const tab = await getActiveTab();
  const url = tab && tab.url ? tab.url : "";
  const entries = await StorageContext.getStorageContexts();
  const ctx = ContextMatcher.pickBestContextEntry(entries, url) || {};
  const customSelectors = Array.isArray(ctx.customSelectors) ? ctx.customSelectors : [];
  const customVars = Array.isArray(ctx.customVars) ? ctx.customVars : [];

  const result = await sendToContent({ action: "fill", customSelectors, customVars });

  if (result) {
    document.getElementById("stat-filled").textContent  = result.filled;
    document.getElementById("stat-skipped").textContent = result.skipped;
    document.getElementById("stat-total").textContent   = result.total;
  } else {
    document.getElementById("stat-filled").textContent  = "!";
    document.getElementById("stat-skipped").textContent = "!";
    document.getElementById("stat-total").textContent   = "?";
  }

  btn.disabled = false;
  btn.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>
    </svg>
    Fill Form Now`;
});

// ── Floating button position settings ─────────

const floatingBtnCornerSelect = document.getElementById("floating-btn-corner");
const floatingGapInputs = {
  top: document.getElementById("floating-gap-top"),
  bottom: document.getElementById("floating-gap-bottom"),
  left: document.getElementById("floating-gap-left"),
  right: document.getElementById("floating-gap-right"),
};
const floatingGapWraps = {
  top: document.getElementById("floating-gap-top-wrap"),
  bottom: document.getElementById("floating-gap-bottom-wrap"),
  left: document.getElementById("floating-gap-left-wrap"),
  right: document.getElementById("floating-gap-right-wrap"),
};

function readFloatingButtonSettingsFromForm() {
  const corner = floatingBtnCornerSelect
    ? floatingBtnCornerSelect.value
    : StorageContext.DEFAULT_FLOATING_BTN_SETTINGS.corner;
  return StorageContext.normalizeFloatingButtonSettings({
    corner,
    gaps: {
      top: floatingGapInputs.top ? floatingGapInputs.top.value : undefined,
      bottom: floatingGapInputs.bottom ? floatingGapInputs.bottom.value : undefined,
      left: floatingGapInputs.left ? floatingGapInputs.left.value : undefined,
      right: floatingGapInputs.right ? floatingGapInputs.right.value : undefined,
    },
  });
}

function updateFloatingGapFieldVisibility(corner) {
  const axes = StorageContext.getFloatingButtonCornerAxes(corner);
  Object.keys(floatingGapWraps).forEach((axis) => {
    const wrap = floatingGapWraps[axis];
    if (wrap) wrap.style.display = axes.includes(axis) ? "block" : "none";
  });
}

function applyFloatingButtonSettingsToForm(settings) {
  const normalized = StorageContext.normalizeFloatingButtonSettings(settings);
  if (floatingBtnCornerSelect) floatingBtnCornerSelect.value = normalized.corner;
  if (floatingGapInputs.top) floatingGapInputs.top.value = String(normalized.gaps.top);
  if (floatingGapInputs.bottom) floatingGapInputs.bottom.value = String(normalized.gaps.bottom);
  if (floatingGapInputs.left) floatingGapInputs.left.value = String(normalized.gaps.left);
  if (floatingGapInputs.right) floatingGapInputs.right.value = String(normalized.gaps.right);
  updateFloatingGapFieldVisibility(normalized.corner);
}

function persistFloatingButtonSettingsFromForm() {
  const settings = readFloatingButtonSettingsFromForm();
  StorageContext.setFloatingButtonSettings(settings, (result) => {
    if (result && result.ok && result.settings) {
      applyFloatingButtonSettingsToForm(result.settings);
    }
  });
}

if (floatingBtnCornerSelect) {
  StorageContext.getFloatingButtonSettings().then((settings) => {
    applyFloatingButtonSettingsToForm(settings);
  });

  floatingBtnCornerSelect.addEventListener("change", () => {
    updateFloatingGapFieldVisibility(floatingBtnCornerSelect.value);
    persistFloatingButtonSettingsFromForm();
  });

  Object.values(floatingGapInputs).forEach((input) => {
    if (!input) return;
    input.addEventListener("change", persistFloatingButtonSettingsFromForm);
    input.addEventListener("blur", persistFloatingButtonSettingsFromForm);
  });
}

// ── Scan button (Fields tab advanced search) ──

let lastLinkedRuleRow = null;

function openOrUpdateLatestCustomRule(selector) {
  if (!selector) return;
  expandCustomRulesSection();
  const container = document.getElementById("custom-rules-container");
  if (!container) return;

  // Always create a NEW rule row synchronously for a Fields-tab click,
  // so we can immediately prefill its selector without racing against
  // async validation in the Add button handler.
  const newRule = { selector: "", valueTemplate: "", mode: "type" };
  const row = createCustomRuleRow(newRule, container);
  container.appendChild(row);

  lastLinkedRuleRow = row;
  setActiveRuleRow(row);

  const selectorInput = row.querySelector(".custom-selector");
  const errorDiv = row.querySelector(".selector-error");
  if (!selectorInput) return;

  selectorInput.value = selector;
  if (errorDiv) {
    errorDiv.style.display = "none";
    errorDiv.textContent = "";
  }
  selectorInput.focus();
  if (row.scrollIntoView) {
    row.scrollIntoView({ block: "nearest" });
  }
}

function switchToCustomTab() {
  const tab = document.querySelector('.tab[data-tab="custom"]');
  if (tab) tab.click();
}

document.getElementById("scan-btn").addEventListener("click", async () => {
  const list = document.getElementById("field-list");
  const attrInput = document.getElementById("field-search-attr");
  const valueInput = document.getElementById("field-search-value");

  const attributeName =
    attrInput && attrInput.value.trim()
      ? attrInput.value.trim()
      : "data-automation-id";
  const valueFilter = valueInput && valueInput.value.trim()
    ? valueInput.value.trim()
    : "";

  const result = await sendToContent({
    action: "scan",
    attributeName,
    valueContains: valueFilter,
    textContains: valueFilter,
  });

  if (!result || !result.ids || result.ids.length === 0) {
    list.innerHTML = `<div class="empty-state">No matching fields found on this page</div>`;
    return;
  }

  const knownPatterns = [
    /first.?name|firstname|fname|given.?name/,
    /last.?name|lastname|lname|sur.?name/,
    /\bname\b/,
    /email|e-mail/,
    /phone|mobile|cell|tel/,
    /username|user.?name|login|handle/,
    /password|passwd|pwd/,
    /confirm.?pass|repeat.?pass/,
    /address|street|addr/,
    /city/,
    /state|province|region|oblast|wojew/,
    /zip|postal|postcode|pocztowy|индекс/,
    /country/,
    /company|organization|org|employer/,
    /birth.?date|dob|date.?of.?birth/,
  ];

  const isKnown = (id) => knownPatterns.some((p) => p.test(id.toLowerCase()));

  list.innerHTML = result.ids
    .map(({ id, attributeName: attrName, attributeValue, tag }) => {
      const label = attributeValue || id || "";
      const fullLabel = attrName ? `${attrName}=${label}` : label;
      const safeTitle = fullLabel.replace(/"/g, "&quot;");
      return `
        <div class="field-item">
          <div class="field-dot ${label && isKnown(label) ? "" : "unknown"}"></div>
          <div class="field-id" title="${safeTitle}">${fullLabel}</div>
          <div class="field-tag">&lt;${tag}&gt;</div>
        </div>
      `;
    })
    .join("");

  const items = Array.from(list.querySelectorAll(".field-item"));
  items.forEach((el, idx) => {
    const meta = result.ids[idx];
    el.addEventListener("click", () => {
      const selector = meta && meta.selector
        ? meta.selector
        : (meta.attributeName && meta.attributeValue
          ? `[${meta.attributeName}="${meta.attributeValue}"]`
          : "");
      if (!selector) return;
      switchToCustomTab();
      openOrUpdateLatestCustomRule(selector);
    });
  });
});

// ── Custom: load saved rules/vars for context ─

function formatActiveTabLabel(url) {
  if (!url) return "No active tab";
  if (url.startsWith("chrome://") || url.startsWith("chrome-extension://")) {
    return url.replace(/^[^:]+:\/\//, "");
  }
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname}${parsed.search || ""}`;
  } catch (_e) {
    return url;
  }
}

function updateActiveTabHeader(url) {
  const el = document.getElementById("active-tab-url");
  if (!el) return;
  const label = formatActiveTabLabel(url);
  el.textContent = label;
  el.title = url || "";
}

async function reloadContextForActiveTab() {
  const tab = await getActiveTab();
  activeTabUrl = tab && tab.url ? tab.url : "";
  updateActiveTabHeader(activeTabUrl);

  const entries = await StorageContext.getStorageContexts();
  const ctx = ContextMatcher.pickBestContextEntry(entries, activeTabUrl);
  const defaultPattern = ContextMatcher.canonicalPattern(activeTabUrl);
  const defaultMode = ContextMatcher.MATCH_MODE.EXACT;
  const selectedPattern = ctx && ctx.pattern ? ctx.pattern : defaultPattern;
  const selectedMode = ctx && ctx.matchMode ? ctx.matchMode : defaultMode;
  activeContextEntryId = ctx && ctx.id ? ctx.id : null;
  setCurrentContextFormState(selectedPattern, selectedMode);
  showContextPatternError("");

  const loadedRules = ctx && Array.isArray(ctx.customSelectors) ? ctx.customSelectors : [];
  const loadedVars = ctx && Array.isArray(ctx.customVars) ? ctx.customVars : [];
  renderCustomRules(loadedRules);
  renderCustomVars(loadedVars);
  lastSavedStateToken = getCurrentStateToken();
}

reloadContextForActiveTab();

if (!isPopupUi && AFF_UI.tabSync !== false && chrome.tabs) {
  if (chrome.tabs.onActivated) {
    chrome.tabs.onActivated.addListener(() => {
      reloadContextForActiveTab();
    });
  }

  if (chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (!changeInfo.url) return;
      getActiveTab().then((tab) => {
        if (tab && tab.id === tabId) reloadContextForActiveTab();
      });
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) reloadContextForActiveTab();
  });
}

// ── Custom selectors: add/save ────────────────

document.getElementById("add-custom-rule-btn").addEventListener("click", async () => {
  const container = document.getElementById("custom-rules-container");
  if (!container) return;

  // If there is an active rule under editing, require it to be valid before adding a new one.
  const { ok } = await validateActiveRule();
  if (!ok) return;

  const wrap = document.createElement("div");
  wrap.className = "config-group custom-rule";
  wrap.style.position = "relative";

  const selectorInput = document.createElement("input");
  selectorInput.className = "config-input custom-selector";
  selectorInput.placeholder = "CSS selector (e.g. [data-automation-id='userName'] input)";
  selectorInput.style.width = "calc(100% - 28px)";

  const valueInput = document.createElement("input");
  valueInput.className = "config-input custom-value";
  valueInput.style.marginTop = "6px";
  valueInput.placeholder = "Value template";
  valueInput.style.width = "calc(100% - 28px)";

  const errorDiv = document.createElement("div");
  errorDiv.className = "selector-error";
  errorDiv.style.marginTop = "4px";
  errorDiv.style.fontSize = "11px";
  errorDiv.style.color = "#f97373";
  errorDiv.style.display = "none";

  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.textContent = "⋮";
  moreBtn.title = "Options";
  moreBtn.style.position = "absolute";
  moreBtn.style.top = "4px";
  moreBtn.style.right = "4px";
  moreBtn.style.padding = "2px 4px";
  moreBtn.style.borderRadius = "999px";
  moreBtn.style.border = "none";
  moreBtn.style.background = "transparent";
  moreBtn.style.color = "var(--muted)";
  moreBtn.style.cursor = "pointer";

  const menu = document.createElement("div");
  menu.className = "options-menu";
  menu.style.position = "absolute";
  menu.style.top = "4px";
  menu.style.right = "24px";
  menu.style.marginTop = "0";
  menu.style.zIndex = "50";
  menu.style.background = "#1a1a2e";
  menu.style.border = "1px solid var(--border)";
  menu.style.borderRadius = "6px";
  menu.style.padding = "4px 0";
  menu.style.fontSize = "11px";
  menu.style.minWidth = "80px";
  menu.style.boxShadow = "0 8px 24px rgba(0,0,0,0.4)";
  menu.style.display = "none";

  const editItem = document.createElement("div");
  editItem.textContent = "Edit";
  editItem.style.padding = "4px 10px";
  editItem.style.cursor = "pointer";
  editItem.addEventListener("mouseenter", () => {
    editItem.style.background = "rgba(255,255,255,0.06)";
  });
  editItem.addEventListener("mouseleave", () => {
    editItem.style.background = "transparent";
  });
  editItem.addEventListener("click", () => {
    setActiveRuleRow(wrap);
    menu.style.display = "none";
    selectorInput.focus();
  });

  const duplicateItem = document.createElement("div");
  duplicateItem.textContent = "Duplicate";
  duplicateItem.style.padding = "4px 10px";
  duplicateItem.style.cursor = "pointer";
  duplicateItem.addEventListener("mouseenter", () => {
    duplicateItem.style.background = "rgba(255,255,255,0.06)";
  });
  duplicateItem.addEventListener("mouseleave", () => {
    duplicateItem.style.background = "transparent";
  });
  duplicateItem.addEventListener("click", () => {
    const container = document.getElementById("custom-rules-container");
    if (!container) return;
    const cloneWrap = document.createElement("div");
    cloneWrap.className = "config-group custom-rule";
    cloneWrap.style.position = "relative";

    const sel = document.createElement("input");
    sel.className = "config-input custom-selector";
    sel.placeholder = selectorInput.placeholder;
    sel.value = selectorInput.value;
    sel.style.width = "calc(100% - 28px)";

    const val = document.createElement("input");
    val.className = "config-input custom-value";
    val.style.marginTop = "6px";
    val.placeholder = valueInput.placeholder;
    val.value = valueInput.value;
    val.style.width = "calc(100% - 28px)";

    const err = document.createElement("div");
    err.className = "selector-error";
    err.style.marginTop = "4px";
    err.style.fontSize = "11px";
    err.style.color = "#f97373";
    err.style.display = "none";

    const more = moreBtn.cloneNode(true);
    const menuClone = menu.cloneNode(false);
    menuClone.className = "options-menu";
    menuClone.style.display = "none";

    const dupItem2 = duplicateItem.cloneNode(true);
    dupItem2.addEventListener("click", () => {
      saveCustomSetup(false);
    });

    const verifyItem2 = document.createElement("div");
    verifyItem2.textContent = "Verify";
    verifyItem2.style.padding = "4px 10px";
    verifyItem2.style.cursor = "pointer";
    verifyItem2.addEventListener("mouseenter", () => {
      verifyItem2.style.background = "rgba(255,255,255,0.06)";
    });
    verifyItem2.addEventListener("mouseleave", () => {
      verifyItem2.style.background = "transparent";
    });
    verifyItem2.addEventListener("click", () => {
      verifySelectorField(sel, err);
    });

    const delItem2 = document.createElement("div");
    delItem2.textContent = "Delete";
    delItem2.style.padding = "4px 10px";
    delItem2.style.cursor = "pointer";
    delItem2.style.color = "#f97373";
    delItem2.addEventListener("mouseenter", () => {
      delItem2.style.background = "rgba(255,255,255,0.06)";
    });
    delItem2.addEventListener("mouseleave", () => {
      delItem2.style.background = "transparent";
    });
    delItem2.addEventListener("click", () => {
      cloneWrap.remove();
      menuClone.style.display = "none";
      saveCustomSetup(false);
    });

    menuClone.appendChild(dupItem2);
    menuClone.appendChild(verifyItem2);
    menuClone.appendChild(delItem2);

    more.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = menuClone.style.display === "none" || menuClone.style.display === "";
      hideAllOptionMenus();
      if (willOpen) menuClone.style.display = "block";
    });

    cloneWrap.appendChild(sel);
    cloneWrap.appendChild(val);
    cloneWrap.appendChild(err);
    cloneWrap.appendChild(more);
    cloneWrap.appendChild(menuClone);
    container.insertBefore(cloneWrap, wrap.nextSibling);
    menu.style.display = "none";
    saveCustomSetup(false);
  });

  const verifyItem = document.createElement("div");
  verifyItem.textContent = "Verify";
  verifyItem.style.padding = "4px 10px";
  verifyItem.style.cursor = "pointer";
  verifyItem.addEventListener("mouseenter", () => {
    verifyItem.style.background = "rgba(255,255,255,0.06)";
  });
  verifyItem.addEventListener("mouseleave", () => {
    verifyItem.style.background = "transparent";
  });
  verifyItem.addEventListener("click", () => {
    verifySelectorField(selectorInput, errorDiv);
    menu.style.display = "none";
  });

  const deleteItem = document.createElement("div");
  deleteItem.textContent = "Delete";
  deleteItem.style.padding = "4px 10px";
  deleteItem.style.cursor = "pointer";
  deleteItem.style.color = "#f97373";
  deleteItem.addEventListener("mouseenter", () => {
    deleteItem.style.background = "rgba(255,255,255,0.06)";
  });
  deleteItem.addEventListener("mouseleave", () => {
    deleteItem.style.background = "transparent";
  });
  deleteItem.addEventListener("click", () => {
    wrap.remove();
    menu.style.display = "none";
    saveCustomSetup(false);
  });

  menu.appendChild(editItem);
  menu.appendChild(duplicateItem);
  menu.appendChild(verifyItem);
  menu.appendChild(deleteItem);

  moreBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = menu.style.display === "none" || menu.style.display === "";
    hideAllOptionMenus();
    if (willOpen) menu.style.display = "block";
  });

  wrap.appendChild(selectorInput);
  wrap.appendChild(valueInput);
  wrap.appendChild(errorDiv);
  wrap.appendChild(moreBtn);
  wrap.appendChild(menu);
  container.appendChild(wrap);
  setActiveRuleRow(wrap);
});

document.getElementById("add-custom-var-btn").addEventListener("click", () => {
  const container = document.getElementById("custom-vars-container");
  if (!container) return;

  const wrap = document.createElement("div");
  wrap.className = "config-group custom-var";
  wrap.style.position = "relative";

  const nameInput = document.createElement("input");
  nameInput.className = "config-input custom-var-key";
  nameInput.placeholder = "Variable name (e.g. userId)";
  nameInput.style.width = "calc(100% - 28px)";

  const typeSelect = document.createElement("select");
  typeSelect.className = "config-input custom-var-type";
  typeSelect.innerHTML = customVarTypeSelectHtml();
  typeSelect.style.marginTop = "6px";
  typeSelect.style.width = "calc(100% - 28px)";

  const valueLabel = document.createElement("label");
  valueLabel.className = "config-label custom-var-value-label";
  valueLabel.style.marginTop = "6px";

  const valueInput = document.createElement("input");
  valueInput.className = "config-input custom-var-value";
  valueInput.placeholder = customVarValuePlaceholder("manual");
  valueInput.style.marginTop = "6px";
  valueInput.style.width = "calc(100% - 28px)";

  const localeSelect = document.createElement("select");
  localeSelect.className = "config-input custom-var-locale-value";
  localeSelect.setAttribute("aria-label", "Address locale");
  localeSelect.style.marginTop = "6px";
  localeSelect.style.width = "calc(100% - 28px)";
  localeSelect.innerHTML = addressLocaleOptionsHtml("random");
  localeSelect.value = "random";

  bindCustomVarTypeValueControls(typeSelect, valueInput, localeSelect, valueLabel);

  const errorDiv = document.createElement("div");
  errorDiv.className = "custom-var-error";
  errorDiv.style.marginTop = "4px";
  errorDiv.style.fontSize = "11px";
  errorDiv.style.color = "#f97373";
  errorDiv.style.display = "none";

  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.textContent = "⋮";
  moreBtn.title = "Options";
  moreBtn.style.position = "absolute";
  moreBtn.style.top = "4px";
  moreBtn.style.right = "4px";
  moreBtn.style.padding = "2px 4px";
  moreBtn.style.borderRadius = "999px";
  moreBtn.style.border = "none";
  moreBtn.style.background = "transparent";
  moreBtn.style.color = "var(--muted)";
  moreBtn.style.cursor = "pointer";

  const menu = document.createElement("div");
  menu.className = "options-menu";
  menu.style.position = "absolute";
  menu.style.top = "4px";
  menu.style.right = "24px";
  menu.style.marginTop = "0";
  menu.style.zIndex = "50";
  menu.style.background = "#1a1a2e";
  menu.style.border = "1px solid var(--border)";
  menu.style.borderRadius = "6px";
  menu.style.padding = "4px 0";
  menu.style.fontSize = "11px";
  menu.style.minWidth = "80px";
  menu.style.boxShadow = "0 8px 24px rgba(0,0,0,0.4)";
  menu.style.display = "none";
  const duplicateItem = document.createElement("div");
  duplicateItem.textContent = "Duplicate";
  duplicateItem.style.padding = "4px 10px";
  duplicateItem.style.cursor = "pointer";
  duplicateItem.addEventListener("mouseenter", () => {
    duplicateItem.style.background = "rgba(255,255,255,0.06)";
  });
  duplicateItem.addEventListener("mouseleave", () => {
    duplicateItem.style.background = "transparent";
  });
  duplicateItem.addEventListener("click", () => {
    const container = document.getElementById("custom-vars-container");
    if (!container) return;
    const cloneWrap = document.createElement("div");
    cloneWrap.className = "config-group custom-var";
    cloneWrap.style.position = "relative";

    const keyInput = document.createElement("input");
    keyInput.className = "config-input custom-var-key";
    keyInput.placeholder = nameInput.placeholder;
    keyInput.value = nameInput.value;
    keyInput.style.width = "calc(100% - 28px)";

    const typeSel = document.createElement("select");
    typeSel.className = "config-input custom-var-type";
    typeSel.innerHTML = typeSelect.innerHTML;
    typeSel.value = typeSelect.value;
    typeSel.style.marginTop = "6px";
    typeSel.style.width = "calc(100% - 28px)";

    const valLabel = document.createElement("label");
    valLabel.className = "config-label custom-var-value-label";
    valLabel.style.marginTop = "6px";

    const valInput = document.createElement("input");
    valInput.className = "config-input custom-var-value";
    valInput.placeholder = valueInput.placeholder;
    valInput.value = valueInput.value;
    valInput.style.marginTop = "6px";
    valInput.style.width = "calc(100% - 28px)";

    const localeSel = document.createElement("select");
    localeSel.className = "config-input custom-var-locale-value";
    localeSel.setAttribute("aria-label", "Address locale");
    localeSel.style.marginTop = "6px";
    localeSel.style.width = "calc(100% - 28px)";
    localeSel.innerHTML = localeSelect.innerHTML;
    localeSel.value = localeSelect.value;

    bindCustomVarTypeValueControls(typeSel, valInput, localeSel, valLabel);

    const more2 = moreBtn.cloneNode(true);
    const menu2 = menu.cloneNode(false);
    menu2.style.display = "none";
    menu2.style.zIndex = "50";

    const dup2 = duplicateItem.cloneNode(true);
    dup2.addEventListener("click", () => {
      saveCustomSetup(false);
    });

    const del2 = document.createElement("div");
    del2.textContent = "Delete";
    del2.style.padding = "4px 10px";
    del2.style.cursor = "pointer";
    del2.style.color = "#f97373";
    del2.addEventListener("mouseenter", () => {
      del2.style.background = "rgba(255,255,255,0.06)";
    });
    del2.addEventListener("mouseleave", () => {
      del2.style.background = "transparent";
    });
    del2.addEventListener("click", () => {
      cloneWrap.remove();
      menu2.style.display = "none";
      saveCustomSetup(false);
    });

    menu2.appendChild(dup2);
    menu2.appendChild(del2);

    more2.addEventListener("click", (e) => {
      e.stopPropagation();
      menu2.style.display = menu2.style.display === "none" ? "block" : "none";
    });

    cloneWrap.appendChild(keyInput);
    cloneWrap.appendChild(typeSel);
    cloneWrap.appendChild(valLabel);
    cloneWrap.appendChild(valInput);
    cloneWrap.appendChild(localeSel);
    cloneWrap.appendChild(more2);
    cloneWrap.appendChild(menu2);
    container.insertBefore(cloneWrap, wrap.nextSibling);
    menu.style.display = "none";
    saveCustomSetup(false);
  });

  const deleteItem = document.createElement("div");
  deleteItem.textContent = "Delete";
  deleteItem.style.padding = "4px 10px";
  deleteItem.style.cursor = "pointer";
  deleteItem.style.color = "#f97373";
  deleteItem.addEventListener("mouseenter", () => {
    deleteItem.style.background = "rgba(255,255,255,0.06)";
  });
  deleteItem.addEventListener("mouseleave", () => {
    deleteItem.style.background = "transparent";
  });
  deleteItem.addEventListener("click", () => {
    wrap.remove();
    menu.style.display = "none";
    saveCustomSetup(false);
  });

  menu.appendChild(duplicateItem);
  menu.appendChild(deleteItem);

  moreBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = menu.style.display === "none" || menu.style.display === "";
    hideAllOptionMenus();
    if (willOpen) menu.style.display = "block";
  });

  wrap.appendChild(nameInput);
  wrap.appendChild(typeSelect);
  wrap.appendChild(valueLabel);
  wrap.appendChild(valueInput);
  wrap.appendChild(localeSelect);
  wrap.appendChild(errorDiv);
  wrap.appendChild(moreBtn);
  wrap.appendChild(menu);
  container.appendChild(wrap);
});

// Close any open options menu when clicking elsewhere in the panel
document.addEventListener("click", () => {
  hideAllOptionMenus();
});

function collectCustomSetup() {
  const ruleRows = document.querySelectorAll(".custom-rule");
  const rules = [];

  ruleRows.forEach((row) => {
    const selectorEl = row.querySelector(".custom-selector");
    const valueEl = row.querySelector(".custom-value");
    if (!selectorEl || !valueEl) return;

    const selector = selectorEl.value.trim();
    const valueTemplate = valueEl.value;
     const mode = row.dataset.mode === "select" ? "select" : "type";

    if (selector && valueTemplate) {
      rules.push({ selector, valueTemplate, mode });
    }
  });

  const varRows = document.querySelectorAll(".custom-var");
  const vars = [];

  varRows.forEach((row) => {
    const keyEl = row.querySelector(".custom-var-key");
    const typeEl = row.querySelector(".custom-var-type");
    if (!keyEl || !typeEl) return;

    const key = keyEl.value.trim();
    const type = typeEl.value || "manual";
    if (!key) return;

    if (type === "addressLocale") {
      const value = getCustomVarRowStoredValue(row) || "random";
      vars.push({ key, type, value });
      return;
    }

    const valueEl = row.querySelector(".custom-var-value");
    const value = valueEl ? valueEl.value.trim() : "";
    if (type === "manual") {
      if (value) vars.push({ key, type, value });
      return;
    }

    if (value) {
      vars.push({ key, type, value });
    }
  });

  return { rules, vars: mergeAddressLocaleFromBar(vars) };
}

async function saveCustomSetup(showToast) {
  const { rules, vars } = collectCustomSetup();
  const contextState = getCurrentContextFormState();
  const validation = ContextMatcher.validateContextPattern(contextState.pattern, contextState.matchMode);
  if (!validation.ok) {
    showContextPatternError(validation.message || "Invalid context URL pattern.");
    return;
  }
  showContextPatternError("");
  const entries = await StorageContext.getStorageContexts();
  const entriesWithoutCurrent = activeContextEntryId
    ? entries.filter((entry) => entry && entry.id !== activeContextEntryId)
    : entries;
  const nextEntries = ContextMatcher.saveContextEntry(entriesWithoutCurrent, {
    id: activeContextEntryId || undefined,
    pattern: contextState.pattern,
    matchMode: contextState.matchMode,
    customSelectors: rules,
    customVars: vars,
  });
  const savedEntry = ContextMatcher.pickBestContextEntry(nextEntries, activeTabUrl);
  activeContextEntryId = savedEntry && savedEntry.id ? savedEntry.id : activeContextEntryId;

  StorageContext.setStorageContexts(nextEntries, (result) => {
    if (!result || !result.ok) {
      showStorageSaveError(result && result.error);
      return;
    }
    lastSavedStateToken = JSON.stringify({ rules, vars, contextState });
    // After a successful save, treat all rules as inactive so the next edit
    // session starts with an explicit activation.
    clearActiveRuleRow();
    lastLinkedRuleRow = null;
    // Refresh UI (custom vars + pills) immediately from current in-memory data.
    // Selectors are left as-is to avoid unnecessary redraw/focus loss.
    renderCustomVars(vars);

    if (showToast) {
      const toast = document.getElementById("saved-toast");
      if (toast) {
        const original = toast.textContent;
        toast.textContent = "✓ Custom rules saved";
        toast.classList.add("show");
        setTimeout(() => {
          toast.classList.remove("show");
          toast.textContent = original;
        }, 2000);
      }
    }
  });
}

function getCurrentStateToken() {
  const { rules, vars } = collectCustomSetup();
  const contextState = getCurrentContextFormState();
  return JSON.stringify({ rules, vars, contextState });
}

function hasUnsavedChanges() {
  const current = getCurrentStateToken();
  return current !== lastSavedStateToken;
}

async function validateActiveRule() {
  const rows = Array.from(document.querySelectorAll(".custom-rule"));
  const activeRow =
    rows.find((row) => row.dataset.active === "true" || row.classList.contains("custom-rule-active")) ||
    null;

  if (!activeRow) {
    return { ok: true, hasRow: false };
  }

  const selInput = activeRow.querySelector(".custom-selector");
  const valInput = activeRow.querySelector(".custom-value");
  const errDiv = activeRow.querySelector(".selector-error");
  if (!selInput || !valInput || !errDiv) {
    return { ok: true, hasRow: false };
  }

  const selector = selInput.value.trim();
  const valueTemplate = valInput.value.trim();

  if (!selector) {
    errDiv.textContent = "Selector is empty.";
    errDiv.style.display = "block";
    selInput.focus();
    return { ok: false, hasRow: true };
  }

  if (!valueTemplate) {
    errDiv.textContent = "Value template is empty.";
    errDiv.style.display = "block";
    valInput.focus();
    return { ok: false, hasRow: true };
  }

  const ok = await verifySelectorField(selInput, errDiv);
  if (!ok) {
    selInput.focus();
  }
  return { ok, hasRow: true };
}

document.getElementById("save-custom-rules-btn").addEventListener("click", async () => {
  const { ok } = await validateActiveRule();
  if (!ok) return;
  saveCustomSetup(true);
});

if (isPopupUi) {
  const closeBtn = document.getElementById("close-popup-btn");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      const panel = document.getElementById("close-confirm-panel");
      if (!panel) {
        window.close();
        return;
      }
      if (!hasUnsavedChanges()) {
        window.close();
        return;
      }
      panel.style.display = "block";
    });
  }

  document.getElementById("close-confirm-cancel")?.addEventListener("click", () => {
    const panel = document.getElementById("close-confirm-panel");
    if (panel) panel.style.display = "none";
  });

  document.getElementById("close-confirm-discard")?.addEventListener("click", () => {
    window.close();
  });

  document.getElementById("close-confirm-save")?.addEventListener("click", async () => {
    const panel = document.getElementById("close-confirm-panel");
    const { ok } = await validateActiveRule();
    if (!ok) return;
    await saveCustomSetup(true);
    if (panel) panel.style.display = "none";
    window.close();
  });
}

// ── Import / export config as JSON ─────────────

function showImportPatternError(message) {
  const errorEl = document.getElementById("import-pattern-error");
  if (!errorEl) return;
  if (!message) {
    errorEl.textContent = "";
    errorEl.style.display = "none";
    return;
  }
  errorEl.textContent = message;
  errorEl.style.display = "block";
}

function autoSizeImportPatternInput() {
  const patternInput = document.getElementById("import-pattern-input");
  if (!patternInput) return;
  patternInput.style.height = "auto";
  const nextHeight = Math.max(40, Math.min(patternInput.scrollHeight, 180));
  patternInput.style.height = `${nextHeight}px`;
}

function showImportJsonError(message) {
  const errorEl = document.getElementById("import-json-error");
  if (!errorEl) return;
  if (!message) {
    errorEl.textContent = "";
    errorEl.style.display = "none";
    return;
  }
  errorEl.textContent = message;
  errorEl.style.display = "block";
}

const IMPORT_JSON_MAX_BYTES = 1024 * 1024;
let importJsonSourceLabel = "";

function hideImportConfirmPanel() {
  const panel = document.getElementById("import-confirm-panel");
  if (panel) {
    panel.style.display = "none";
    panel.classList.remove("is-dragover");
  }
  showImportPatternError("");
  showImportJsonError("");
}

function resetImportInputs() {
  const jsonInput = document.getElementById("import-json-input");
  if (jsonInput) jsonInput.value = "";
  const fileInput = document.getElementById("import-json-file");
  if (fileInput) fileInput.value = "";
  importJsonSourceLabel = "";
  showImportJsonError("");
  syncImportJsonFileButton();
}

function syncImportJsonFileButton() {
  const field = document.querySelector("#import-confirm-panel .import-json-field");
  const jsonInput = document.getElementById("import-json-input");
  if (!field) return;
  const hasJson = !!(jsonInput && jsonInput.value.trim());
  field.classList.toggle("has-json", hasJson);
}

function updateImportSourceCaptionFromJson(text, sourceLabel) {
  const caption = document.getElementById("import-source-caption");
  if (!caption) return;
  const trimmed = (text || "").trim();
  const label = sourceLabel || importJsonSourceLabel;
  if (!trimmed) {
    caption.textContent = "Choose a JSON file or paste JSON from a downloaded config.";
    return;
  }
  try {
    const json = JSON.parse(trimmed);
    const pattern =
      typeof json.pattern === "string" && json.pattern.trim()
        ? json.pattern.trim()
        : "(none)";
    const matchMode =
      typeof json.matchMode === "string" && json.matchMode
        ? json.matchMode
        : ContextMatcher.MATCH_MODE.EXACT;
    const prefix = label ? `From ${label}` : "From pasted JSON";
    caption.textContent = `${prefix}: ${pattern} (${matchMode})`;
    showImportJsonError("");
  } catch (_e) {
    caption.textContent = label
      ? `From ${label}: JSON is invalid.`
      : "Choose a JSON file or paste JSON from a downloaded config.";
  }
}

function applyPatternFromImportedJson(text) {
  const patternInput = document.getElementById("import-pattern-input");
  const matchModeInput = document.getElementById("import-match-mode");
  if (!patternInput || !matchModeInput) return;
  try {
    const json = JSON.parse((text || "").trim());
    if (typeof json.pattern === "string" && json.pattern.trim()) {
      patternInput.value = json.pattern.trim();
      autoSizeImportPatternInput();
    }
    if (typeof json.matchMode === "string" && json.matchMode) {
      const hasOption = Array.from(matchModeInput.options).some(
        (option) => option.value === json.matchMode
      );
      if (hasOption) matchModeInput.value = json.matchMode;
    }
    const validation = ContextMatcher.validateContextPattern(
      patternInput.value.trim(),
      matchModeInput.value
    );
    showImportPatternError(validation.ok ? "" : validation.message);
  } catch (_e) {
    // Invalid JSON is reported by parseImportJsonText / caption.
  }
}

function applyImportedJsonText(text, sourceLabel) {
  const jsonInput = document.getElementById("import-json-input");
  importJsonSourceLabel = sourceLabel || "";
  if (jsonInput) jsonInput.value = text || "";
  syncImportJsonFileButton();
  updateImportSourceCaptionFromJson(text, sourceLabel);
  const parsed = parseImportJsonText(text);
  if (!parsed.ok) {
    showImportJsonError(parsed.message);
    return;
  }
  showImportJsonError("");
  applyPatternFromImportedJson(text);
}

function readImportJsonFile(file) {
  if (!file) return;
  if (file.size > IMPORT_JSON_MAX_BYTES) {
    showImportJsonError("JSON file is too large (max 1 MB).");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const text = typeof reader.result === "string" ? reader.result : "";
    applyImportedJsonText(text, file.name || "file");
  };
  reader.onerror = () => {
    showImportJsonError("Could not read the selected file.");
  };
  reader.readAsText(file);
}

function openImportConfirmPanel() {
  const panel = document.getElementById("import-confirm-panel");
  const caption = document.getElementById("import-source-caption");
  const patternInput = document.getElementById("import-pattern-input");
  const matchModeInput = document.getElementById("import-match-mode");
  const jsonInput = document.getElementById("import-json-input");
  const popupHint = document.getElementById("import-file-popup-hint");
  if (!panel || !patternInput || !matchModeInput) return;

  const defaultPattern = ContextMatcher.canonicalPattern(activeTabUrl);
  const defaultMode = ContextMatcher.MATCH_MODE.EXACT;

  resetImportInputs();
  if (caption) {
    caption.textContent = "Choose a JSON file or paste JSON from a downloaded config.";
  }
  if (popupHint) {
    popupHint.style.display = isPopupUi ? "block" : "none";
  }

  patternInput.value = defaultPattern || "";
  matchModeInput.value = defaultMode;
  showImportPatternError("");

  panel.style.display = "block";
  requestAnimationFrame(() => {
    autoSizeImportPatternInput();
  });
  if (jsonInput) {
    jsonInput.focus();
    panel.scrollIntoView({ block: "nearest" });
  } else {
    patternInput.focus();
  }
}

function parseImportJsonText(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) {
    return { ok: false, message: "Choose a JSON file or paste JSON configuration text first." };
  }
  try {
    const json = JSON.parse(trimmed);
    return {
      ok: true,
      customSelectors: Array.isArray(json.customSelectors) ? json.customSelectors : [],
      customVars: Array.isArray(json.customVars) ? json.customVars : [],
    };
  } catch (err) {
    return { ok: false, message: "Invalid JSON. Check the file or pasted text and try again." };
  }
}

document.getElementById("export-config-btn").addEventListener("click", async () => {
  const entries = await StorageContext.getStorageContexts();
  const state = getCurrentContextFormState();
  const ctx =
    ContextMatcher.pickBestContextEntry(entries, activeTabUrl) ||
    ContextMatcher.normalizeEntry({
      pattern: state.pattern,
      matchMode: state.matchMode,
      customSelectors: [],
      customVars: [],
    }) || {};

  const payload = {
    pattern: ctx.pattern || state.pattern || "",
    matchMode: ctx.matchMode || state.matchMode || ContextMatcher.MATCH_MODE.EXACT,
    customSelectors: Array.isArray(ctx.customSelectors) ? ctx.customSelectors : [],
    customVars: Array.isArray(ctx.customVars) ? ctx.customVars : [],
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "autoform-config.json";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
});

document.getElementById("open-import-btn").addEventListener("click", () => {
  openImportConfirmPanel();
});

document.getElementById("import-confirm-btn").addEventListener("click", async () => {
  const jsonInput = document.getElementById("import-json-input");
  const patternInput = document.getElementById("import-pattern-input");
  const matchModeInput = document.getElementById("import-match-mode");
  if (!jsonInput || !patternInput || !matchModeInput) return;

  const parsed = parseImportJsonText(jsonInput.value);
  if (!parsed.ok) {
    showImportJsonError(parsed.message);
    return;
  }
  showImportJsonError("");

  const pattern = patternInput.value.trim();
  const matchMode = matchModeInput.value || ContextMatcher.MATCH_MODE.EXACT;
  const validation = ContextMatcher.validateContextPattern(pattern, matchMode);
  if (!validation.ok) {
    showImportPatternError(validation.message || "Context URL pattern is invalid.");
    return;
  }

  const { customSelectors, customVars } = parsed;
  const sanitizedVars = sanitizeCustomVarsList(customVars);
  const entries = await StorageContext.getStorageContexts();
  const nextEntries = ContextMatcher.saveContextEntry(entries, {
    pattern,
    matchMode,
    customSelectors,
    customVars: sanitizedVars,
  });

  StorageContext.setStorageContexts(nextEntries, (result) => {
    if (!result || !result.ok) {
      showStorageSaveError(result && result.error, true);
      return;
    }
    const savedEntry = ContextMatcher.pickBestContextEntry(nextEntries, activeTabUrl);
    activeContextEntryId = savedEntry && savedEntry.id ? savedEntry.id : null;
    setCurrentContextFormState(pattern, matchMode);
    showContextPatternError("");
    renderCustomRules(customSelectors);
    renderCustomVars(sanitizedVars);
    resetImportInputs();
    hideImportConfirmPanel();
    lastSavedStateToken = getCurrentStateToken();
  });
});

document.getElementById("import-cancel-btn").addEventListener("click", () => {
  resetImportInputs();
  hideImportConfirmPanel();
});

const importJsonInput = document.getElementById("import-json-input");
const importPatternInput = document.getElementById("import-pattern-input");
const importMatchModeInput = document.getElementById("import-match-mode");
const importFileInput = document.getElementById("import-json-file");
const importFileBtn = document.getElementById("import-json-file-btn");
const importConfirmPanel = document.getElementById("import-confirm-panel");

if (importJsonInput) {
  importJsonInput.addEventListener("input", () => {
    importJsonSourceLabel = "";
    if (importFileInput) importFileInput.value = "";
    syncImportJsonFileButton();
    updateImportSourceCaptionFromJson(importJsonInput.value);
  });
}

if (importFileBtn && importFileInput) {
  importFileBtn.addEventListener("click", () => {
    importFileInput.click();
  });
  importFileInput.addEventListener("change", () => {
    const file = importFileInput.files && importFileInput.files[0];
    readImportJsonFile(file);
  });
}

if (importConfirmPanel) {
  importConfirmPanel.addEventListener("dragover", (event) => {
    if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    importConfirmPanel.classList.add("is-dragover");
  });
  importConfirmPanel.addEventListener("dragleave", (event) => {
    if (event.relatedTarget && importConfirmPanel.contains(event.relatedTarget)) return;
    importConfirmPanel.classList.remove("is-dragover");
  });
  importConfirmPanel.addEventListener("drop", (event) => {
    event.preventDefault();
    importConfirmPanel.classList.remove("is-dragover");
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) readImportJsonFile(file);
  });
}

if (importPatternInput) {
  importPatternInput.addEventListener("input", () => {
    autoSizeImportPatternInput();
    const pattern = importPatternInput.value.trim();
    const matchMode = importMatchModeInput ? importMatchModeInput.value : ContextMatcher.MATCH_MODE.EXACT;
    const valid = ContextMatcher.validateContextPattern(pattern, matchMode);
    showImportPatternError(valid.ok ? "" : valid.message);
  });
}
if (importMatchModeInput) {
  importMatchModeInput.addEventListener("change", () => {
    const pattern = importPatternInput ? importPatternInput.value.trim() : "";
    const matchMode = importMatchModeInput.value;
    const valid = ContextMatcher.validateContextPattern(pattern, matchMode);
    showImportPatternError(valid.ok ? "" : valid.message);
  });
}

async function verifySelectorField(selectorInput, errorDiv) {
  if (!selectorInput || !errorDiv) return false;
  const selector = selectorInput.value.trim();
  errorDiv.style.display = "none";
  errorDiv.textContent = "";

  if (!selector) {
    errorDiv.textContent = "Selector is empty.";
    errorDiv.style.display = "block";
    return false;
  }

  // Check for duplicates in current config (excluding this row)
  const all = Array.from(document.querySelectorAll(".custom-selector"));
  const duplicates = all.filter((el) => el !== selectorInput && el.value.trim() === selector);
  if (duplicates.length > 0) {
    errorDiv.textContent = "Selector already exists.";
    errorDiv.style.display = "block";
    return false;
  }

  errorDiv.textContent = "Verifying...";
  errorDiv.style.display = "block";
  errorDiv.style.color = "var(--muted)";

  try {
    const res = await sendToContent({ action: "verifySelector", selector });
    if (!res) {
      errorDiv.textContent = "Could not reach page to verify.";
      errorDiv.style.color = "#f97373";
      return false;
    }
    if (res.ok) {
      errorDiv.textContent = "Selector looks valid and unique.";
      errorDiv.style.color = "#4ade80";
      return true;
    } else {
      errorDiv.style.color = "#f97373";
      switch (res.reason) {
        case "not_found":
          errorDiv.textContent = "No element found for this selector.";
          break;
        case "not_unique":
          errorDiv.textContent = `Selector matches multiple elements (${res.count}).`;
          break;
        case "not_typable":
          errorDiv.textContent = "Element found but is not a typable input.";
          break;
        case "invalid_selector":
          errorDiv.textContent = "Invalid selector syntax.";
          break;
        default:
          errorDiv.textContent = "Verification failed.";
      }
    }
  } catch (e) {
    errorDiv.textContent = "Verification error.";
    errorDiv.style.color = "#f97373";
  }
  return false;
}

// Track last focused template input for variable insertion & suggestions
document.addEventListener("focusin", (e) => {
  const target = e.target;
  if (target && target.classList && target.classList.contains("custom-value")) {
    lastFocusedTemplateInput = target;
  }
});

function ensureVarSuggestBox() {
  if (varSuggestBox) return varSuggestBox;
  const box = document.createElement("div");
  box.id = "var-suggest-box";
  box.style.position = "fixed";
  box.style.zIndex = "9999";
  box.style.background = "#1a1a2e";
  box.style.border = "1px solid var(--border)";
  box.style.borderRadius = "6px";
  box.style.padding = "4px 0";
  box.style.fontSize = "11px";
  box.style.minWidth = "120px";
  box.style.boxShadow = "0 8px 24px rgba(0,0,0,0.4)";
  box.style.display = "none";
  document.body.appendChild(box);
  varSuggestBox = box;
  return box;
}

function hideVarSuggestions() {
  if (varSuggestBox) {
    varSuggestBox.style.display = "none";
    varSuggestBox._targetInput = null;
  }
}

function showVarSuggestionsForInput(input) {
  if (!customVarsCache || customVarsCache.length === 0) return;
  const box = ensureVarSuggestBox();

  const keys = customVarsCache
    .map((v) => (v && v.key ? v.key.trim() : ""))
    .filter((k, idx, arr) => k && arr.indexOf(k) === idx);
  if (keys.length === 0) {
    hideVarSuggestions();
    return;
  }

  const rect = input.getBoundingClientRect();
  box.style.left = `${rect.left}px`;
  box.style.top = `${rect.bottom + 4}px`;

  box.innerHTML = "";
  keys.forEach((key) => {
    const item = document.createElement("div");
    item.textContent = key;
    item.style.padding = "4px 10px";
    item.style.cursor = "pointer";
    item.style.whiteSpace = "nowrap";
    item.addEventListener("mouseenter", () => {
      item.style.background = "rgba(255,255,255,0.06)";
    });
    item.addEventListener("mouseleave", () => {
      item.style.background = "transparent";
    });
    item.addEventListener("click", () => {
      const target = box._targetInput;
      if (!target) return;
      const cursor = target.selectionStart != null ? target.selectionStart : target.value.length;
      const beforeFull = target.value.slice(0, cursor);
      const after = target.value.slice(cursor);
      // replace the last "{{" with {{key}}
      const lastIdx = beforeFull.lastIndexOf("{{");
      const before =
        lastIdx >= 0 ? beforeFull.slice(0, lastIdx) : beforeFull;
      const insert = `{{${key}}}`;
      target.value = `${before}${insert}${after}`;
      const caret = (before + insert).length;
      target.focus();
      target.setSelectionRange(caret, caret);
      hideVarSuggestions();
    });
    box.appendChild(item);
  });

  box._targetInput = input;
  box.style.display = "block";
}

document.addEventListener("input", (e) => {
  const target = e.target;
  if (!target || !target.classList || !target.classList.contains("custom-value")) return;
  const cursor = target.selectionStart != null ? target.selectionStart : target.value.length;
  const before = target.value.slice(0, cursor);
  if (before.endsWith("{{")) {
    showVarSuggestionsForInput(target);
  } else {
    // hide suggestions if user typed past the opening {{
    hideVarSuggestions();
  }
});

document.addEventListener("click", (e) => {
  if (!varSuggestBox || varSuggestBox.style.display === "none") return;
  if (e.target === varSuggestBox || varSuggestBox.contains(e.target)) return;
  hideVarSuggestions();
});

const contextPatternInput = document.getElementById("context-pattern-input");
const contextMatchModeInput = document.getElementById("context-match-mode");

function autoSizeContextPatternInput() {
  if (!contextPatternInput) return;
  contextPatternInput.style.height = "auto";
  const nextHeight = Math.max(40, Math.min(contextPatternInput.scrollHeight, 180));
  contextPatternInput.style.height = `${nextHeight}px`;
}

if (contextPatternInput) {
  autoSizeContextPatternInput();
  contextPatternInput.addEventListener("input", () => {
    autoSizeContextPatternInput();
    const { pattern, matchMode } = getCurrentContextFormState();
    const valid = ContextMatcher.validateContextPattern(pattern, matchMode);
    showContextPatternError(valid.ok ? "" : valid.message);
  });
}
if (contextMatchModeInput) {
  contextMatchModeInput.addEventListener("change", () => {
    const { pattern, matchMode } = getCurrentContextFormState();
    const valid = ContextMatcher.validateContextPattern(pattern, matchMode);
    showContextPatternError(valid.ok ? "" : valid.message);
  });
}

// ── Custom tab autosave on blur ────────────────

(function setupCustomAutosave() {
  const panel = document.getElementById("tab-custom");
  if (!panel) return;

  let autosaveTimeout = null;

  panel.addEventListener("focusout", (event) => {
    // Only trigger autosave when focus leaves the entire Custom panel,
    // not when it simply moves between controls inside the panel.
    const nextActive =
      (event && event.relatedTarget) || document.activeElement || null;
    if (nextActive && panel.contains(nextActive)) {
      return;
    }

    // Popup: autosave when focus leaves the popup window.
    // Side panel: autosave when focus moves to the page or another extension tab.
    if (document.hasFocus && document.hasFocus()) {
      if (isPopupUi) {
        return;
      }
      const nextTab = nextActive && nextActive.closest
        ? nextActive.closest(".panel")
        : null;
      if (!nextTab || nextTab.id === "tab-custom") {
        return;
      }
    }

    if (autosaveTimeout) clearTimeout(autosaveTimeout);
    autosaveTimeout = setTimeout(async () => {
      // Skip autosave while any custom var is incomplete (e.g. new row being edited)
      const varRows = Array.from(document.querySelectorAll(".custom-var"));
      const hasIncompleteVar = varRows.some((row) => {
        const keyEl = row.querySelector(".custom-var-key");
        const typeEl = row.querySelector(".custom-var-type");
        const key = keyEl ? keyEl.value.trim() : "";
        const type = typeEl ? typeEl.value : "manual";
        if (!key) return true;
        if (type === "addressLocale") return false;
        if (type !== "manual") return false;
        const valEl = row.querySelector(".custom-var-value");
        const val = valEl ? valEl.value.trim() : "";
        return !val;
      });

      if (hasIncompleteVar) return;

      const { ok } = await validateActiveRule();
      if (!ok) return;
      saveCustomSetup(false);
    }, 300);
  });
})();

// ── Expandable sections & pills positioning ────

(function setupExpandableSectionsAndPills() {
  const contextTitle = document.getElementById("section-context-url-title");
  const contextBody = document.getElementById("context-url-body");
  const contextIndicator = document.getElementById("toggle-context-url-indicator");

  const rulesTitle = document.getElementById("section-custom-rules-title");
  const rulesBody = document.getElementById("custom-rules-body");
  const rulesIndicator = document.getElementById("toggle-custom-rules-indicator");

  const varsTitle = document.getElementById("section-custom-vars-title");
  const varsBody = document.getElementById("custom-vars-body");
  const varsIndicator = document.getElementById("toggle-custom-vars-indicator");

  function toggleSection(body, indicator) {
    if (!body || !indicator) return;
    const isHidden = body.style.display === "none";
    body.style.display = isHidden ? "" : "none";
    indicator.textContent = isHidden ? "▾" : "▸";
  }

  if (contextTitle && contextBody && contextIndicator) {
    contextTitle.addEventListener("click", () => toggleSection(contextBody, contextIndicator));
  }
  if (rulesTitle && rulesBody && rulesIndicator) {
    rulesTitle.addEventListener("click", () => toggleSection(rulesBody, rulesIndicator));
  }
  if (varsTitle && varsBody && varsIndicator) {
    varsTitle.addEventListener("click", () => toggleSection(varsBody, varsIndicator));
  }

  const addressLocaleBar = document.getElementById("address-locale-select");
  if (addressLocaleBar) {
    addressLocaleBar.addEventListener("change", () => {
      document.querySelectorAll(".custom-var").forEach((row) => {
        const keyEl = row.querySelector(".custom-var-key");
        const localeEl = row.querySelector(".custom-var-locale-value");
        if (
          keyEl &&
          keyEl.value.trim() === "addressLocale" &&
          localeEl
        ) {
          localeEl.value = addressLocaleBar.value;
        }
      });
      setAddressLocaleMigrateHint(false);
      saveCustomSetup(false);
    });
  }

  const pills = document.getElementById("custom-vars-pills");
  if (!pills) return;

  document.addEventListener("focusin", (e) => {
    const target = e.target;
    if (!target || !target.classList || !target.classList.contains("custom-value")) return;
    const group = target.closest(".config-group");
    if (!group || !group.parentElement) return;
    group.insertAdjacentElement("afterend", pills);
  });
})();

// ── Toolbar UI mode (popup vs side panel) ─────

(function setupUiModeSelector() {
  const toggle = document.getElementById("ui-mode-toggle");
  const labelSide = document.getElementById("ui-mode-label-sidepanel");
  const labelPopup = document.getElementById("ui-mode-label-popup");
  const switchBtn = document.getElementById("ui-mode-switch");
  const hint = document.getElementById("ui-mode-hint");
  if (!toggle || !StorageContext.getUiMode) return;

  let currentMode = StorageContext.UI_MODES.SIDE_PANEL;

  function updateHint(mode) {
    if (!hint) return;
    hint.innerHTML =
      mode === StorageContext.UI_MODES.POPUP
        ? "Side panel closes when you switch here. Next toolbar click opens the popup."
        : "Popup closes when you switch here. Next toolbar click opens the side panel.";
  }

  function setToggleVisual(mode) {
    const isPopup = mode === StorageContext.UI_MODES.POPUP;
    toggle.classList.toggle("is-popup", isPopup);
    if (labelSide) labelSide.classList.toggle("active", !isPopup);
    if (labelPopup) labelPopup.classList.toggle("active", isPopup);
  }

  function applyUiModeChange(mode) {
    const switchingToPopup =
      mode === StorageContext.UI_MODES.POPUP && !isPopupUi;
    const switchingToSidePanel =
      mode === StorageContext.UI_MODES.SIDE_PANEL && isPopupUi;

    const sendApply = (windowId) => {
      chrome.runtime.sendMessage(
        { action: "applyUiMode", mode, windowId },
        () => {
          if (switchingToSidePanel) {
            window.close();
            return;
          }
          if (switchingToPopup) {
            window.close();
          }
        }
      );
    };

    if (switchingToPopup && chrome.windows && chrome.windows.getCurrent) {
      chrome.windows.getCurrent((win) => {
        sendApply(win && win.id != null ? win.id : undefined);
      });
      return;
    }

    sendApply(undefined);
  }

  function commitMode(mode) {
    const normalized = normalizeUiModeSelectValue(mode);
    if (normalized === currentMode) return;

    StorageContext.setUiMode(normalized, (result) => {
      if (!result.ok) return;
      currentMode = normalized;
      setToggleVisual(normalized);
      updateHint(normalized);
      applyUiModeChange(normalized);
    });
  }

  StorageContext.getUiMode().then((mode) => {
    currentMode = mode;
    setToggleVisual(mode);
    updateHint(mode);
  });

  if (labelSide) {
    labelSide.addEventListener("click", () => {
      commitMode(StorageContext.UI_MODES.SIDE_PANEL);
    });
  }
  if (labelPopup) {
    labelPopup.addEventListener("click", () => {
      commitMode(StorageContext.UI_MODES.POPUP);
    });
  }
  if (switchBtn) {
    switchBtn.addEventListener("click", () => {
      const next =
        currentMode === StorageContext.UI_MODES.POPUP
          ? StorageContext.UI_MODES.SIDE_PANEL
          : StorageContext.UI_MODES.POPUP;
      commitMode(next);
    });
  }
})();

function normalizeUiModeSelectValue(value) {
  return value === StorageContext.UI_MODES.POPUP
    ? StorageContext.UI_MODES.POPUP
    : StorageContext.UI_MODES.SIDE_PANEL;
}
