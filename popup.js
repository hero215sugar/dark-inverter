// popup.js — Extension action popup for toggling site dark mode, switching Dynamic/Invert/Light mode, "skip if already dark", contrast level (Off/AA/AAA), and element picker.
(function () {
  "use strict";

  const matcher = globalThis.DarkInverterMatcher;
  const toggleBtn = document.getElementById("toggle");
  const modeDynamicBtn = document.getElementById("modeDynamic");
  const modeInvertBtn = document.getElementById("modeInvert");
  const modeLightBtn = document.getElementById("modeLight");
  const detectBtn = document.getElementById("detect");
  const detectLabel = document.getElementById("detectLabel");
  const contrastBtns = {
    off: document.getElementById("contrastOff"),
    AA: document.getElementById("contrastAA"),
    AAA: document.getElementById("contrastAAA"),
  };
  const pickBtn = document.getElementById("pick");
  const manageBtn = document.getElementById("manage");
  const ruleInfoEl = document.getElementById("ruleInfo");

  let selectedMode = "dynamic";
  let refreshSeq = 0;
  let delayedRefreshTimer = null;

  function scheduleRefresh(delayMs = 250) {
    if (delayedRefreshTimer) clearTimeout(delayedRefreshTimer);
    delayedRefreshTimer = setTimeout(() => {
      delayedRefreshTimer = null;
      refreshState();
    }, delayMs);
  }

  function setSwitchVisual(btn, isOn) {
    btn.classList.toggle("on", isOn);
    btn.setAttribute("aria-checked", isOn ? "true" : "false");
  }

  function setModeVisual(mode) {
    selectedMode = matcher.normalizeMode(mode);
    modeDynamicBtn.setAttribute("aria-pressed", selectedMode === "dynamic" ? "true" : "false");
    modeInvertBtn.setAttribute("aria-pressed", selectedMode === "invert" ? "true" : "false");
    modeLightBtn.setAttribute("aria-pressed", selectedMode === "light" ? "true" : "false");
    detectLabel.textContent = selectedMode === "light" ? "Skip if already light" : "Skip if already dark";
  }

  function setContrastVisual(level) {
    for (const [key, btn] of Object.entries(contrastBtns)) {
      btn.setAttribute("aria-pressed", key === level ? "true" : "false");
    }
  }

  function setRuleHint(text) {
    if (text) {
      ruleInfoEl.textContent = text;
      ruleInfoEl.hidden = false;
    } else {
      ruleInfoEl.textContent = "";
      ruleInfoEl.hidden = true;
    }
  }

  async function getActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  async function refreshState() {
    const seq = ++refreshSeq;
    const stored = await chrome.storage.local.get(["darkSites", "contrastLevel", "autoContrast"]);
    if (seq !== refreshSeq) return;
    const darkSites = stored.darkSites || [];
    setContrastVisual(matcher.resolveContrastLevel(stored));

    const tab = await getActiveTab();
    if (seq !== refreshSeq) return;
    if (!tab?.url || !matcher.isHttpUrl(tab.url)) {
      toggleBtn.disabled = true;
      modeDynamicBtn.disabled = true;
      modeInvertBtn.disabled = true;
      modeLightBtn.disabled = true;
      detectBtn.disabled = true;
      pickBtn.disabled = true;
      setSwitchVisual(toggleBtn, false);
      setRuleHint("Unavailable on this page");
      return;
    }

    toggleBtn.disabled = false;
    modeDynamicBtn.disabled = false;
    modeInvertBtn.disabled = false;
    modeLightBtn.disabled = false;
    pickBtn.disabled = false;

    const matched = matcher.findMatchingSites(darkSites, tab.url);
    const active = matched.length > 0;
    setSwitchVisual(toggleBtn, active);

    const best = matcher.resolveSiteEntry ? matcher.resolveSiteEntry(darkSites, tab.url) : matched[0] || null;
    const settings = best ? { mode: best.mode, detect: best.detect } : null;
    setModeVisual(settings ? settings.mode : selectedMode);
    detectBtn.disabled = !active;
    setSwitchVisual(detectBtn, settings ? settings.detect : true);

    const origin = new URL(tab.url).origin;
    const hints = [];
    if (active && best && best.pattern !== origin) {
      hints.push(`Rule: ${best.pattern}`);
    }
    // Report when the page was left untouched because it already has the wanted theme
    if (active && tab.id) {
      try {
        const state = await chrome.tabs.sendMessage(tab.id, { type: "page-state" });
        if (seq !== refreshSeq) return;
        if (state && state.ok && state.theme === "skip") {
          hints.push(
            state.siteMode === "light"
              ? "Page is already light, so it was left unchanged"
              : "Page is already dark, so it was left unchanged"
          );
        }
      } catch {
        // Content script not attached yet
      }
    }
    // Issue #9: On-demand override element match count (computed only when popup opens — zero page-load overhead)
    if (active && tab.id) {
      try {
        const stats = await chrome.tabs.sendMessage(tab.id, { type: "override-stats" });
        if (seq !== refreshSeq) return;
        if (stats && stats.ok && stats.totalRules > 0) {
          hints.push(
            `Overrides: ${stats.matchedElements} el (${stats.activeRules}/${stats.totalRules} rules)`
          );
        }
      } catch {
        // Content script not attached yet
      }
    }
    if (seq !== refreshSeq) return;
    setRuleHint(hints.join(" · "));
  }

  toggleBtn.addEventListener("click", async () => {
    const tab = await getActiveTab();
    if (!tab?.url || !matcher.isHttpUrl(tab.url)) return;

    const { darkSites = [] } = await chrome.storage.local.get("darkSites");
    const updated = matcher.toggleSiteForUrl(darkSites, tab.url, selectedMode);
    await chrome.storage.local.set({ darkSites: updated });
    await refreshState();
    scheduleRefresh(300);
  });

  async function onSelectMode(mode) {
    setModeVisual(mode);
    const tab = await getActiveTab();
    if (!tab?.url || !matcher.isHttpUrl(tab.url)) return;
    const { darkSites = [] } = await chrome.storage.local.get("darkSites");
    const updated = matcher.setSiteModeForUrl(darkSites, tab.url, mode);
    await chrome.storage.local.set({ darkSites: updated });
    await refreshState();
    scheduleRefresh(300);
  }

  modeDynamicBtn.addEventListener("click", () => onSelectMode("dynamic"));
  modeInvertBtn.addEventListener("click", () => onSelectMode("invert"));
  modeLightBtn.addEventListener("click", () => onSelectMode("light"));

  detectBtn.addEventListener("click", async () => {
    const tab = await getActiveTab();
    if (!tab?.url || !matcher.isHttpUrl(tab.url)) return;
    const { darkSites = [] } = await chrome.storage.local.get("darkSites");
    const settings = matcher.resolveSiteSettings(darkSites, tab.url);
    if (!settings) return;
    const nextDetect = !settings.detect;
    setSwitchVisual(detectBtn, nextDetect);
    const updated = matcher.setSiteDetectForUrl(darkSites, tab.url, nextDetect);
    await chrome.storage.local.set({ darkSites: updated });
    // Give the tab a moment to re-apply before reading its state
    scheduleRefresh(300);
  });

  for (const [level, btn] of Object.entries(contrastBtns)) {
    btn.addEventListener("click", async () => {
      setContrastVisual(level);
      await chrome.storage.local.set({ contrastLevel: level });
    });
  }

  pickBtn.addEventListener("click", async () => {
    const tab = await getActiveTab();
    if (!tab?.id || !tab?.url || !matcher.isHttpUrl(tab.url)) return;

    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          if (typeof window.__darkInverterCleanupPicker === "function") {
            window.__darkInverterCleanupPicker();
          }

          const box = document.createElement("div");
          box.id = "dark-inverter-picker-box";
          Object.assign(box.style, {
            position: "fixed",
            pointerEvents: "none",
            zIndex: "2147483646",
            border: "2px solid #4a90d9",
            borderRadius: "2px",
            display: "none",
            boxShadow: "0 0 0 99999px rgba(0,0,0,0.3)",
          });
          document.documentElement.appendChild(box);

          const label = document.createElement("div");
          label.id = "dark-inverter-picker-label";
          label.textContent = "Click to select \u00b7 Esc to cancel";
          Object.assign(label.style, {
            position: "fixed",
            top: "10px",
            left: "50%",
            transform: "translateX(-50%)",
            background: "#000",
            color: "#fff",
            padding: "6px 12px",
            borderRadius: "4px",
            zIndex: "2147483647",
            fontFamily: "sans-serif",
            fontSize: "13px",
            pointerEvents: "none",
          });
          document.documentElement.appendChild(label);

          const prevCursor = document.body ? document.body.style.cursor : "";
          if (document.body) document.body.style.cursor = "crosshair";

          let currentTarget = null;

          function cleanup() {
            box.remove();
            label.remove();
            if (document.body) document.body.style.cursor = prevCursor;
            currentTarget = null;
            document.removeEventListener("pointerdown", blockPointer, true);
            document.removeEventListener("mousedown", blockPointer, true);
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("mouseover", onHover, true);
            document.removeEventListener("keydown", onKey, true);
            document.removeEventListener("scroll", onScroll, true);
            delete window.__darkInverterCleanupPicker;
          }
          window.__darkInverterCleanupPicker = cleanup;

          function resolvePickTarget(el) {
            if (!el || el === box || el === label) return null;
            if (el.tagName === "DI-EMOJI" && el.parentElement) return el.parentElement;
            return el;
          }

          function isUniqueSelector(sel, targetEl) {
            if (!sel || sel.length > 512) return false;
            try {
              const matches = document.querySelectorAll(sel);
              return matches.length === 1 && matches[0] === targetEl;
            } catch {
              return false;
            }
          }

          function buildSelector(targetEl, includeClasses) {
            if (targetEl.id) {
              const byId = `#${CSS.escape(targetEl.id)}`;
              if (byId.length <= 512) return byId;
            }
            const parts = [];
            let el = targetEl;
            while (el && el !== document.body && el !== document.documentElement) {
              if (el.id) {
                const byId = `#${CSS.escape(el.id)}`;
                parts.unshift(byId);
                break;
              }
              let part = el.tagName.toLowerCase();
              if (includeClasses && el.classList.length) {
                part += "." + CSS.escape(el.classList[0]);
              }
              const parent = el.parentElement;
              if (parent) {
                const siblings = Array.from(parent.children).filter(
                  (c) => c.tagName === el.tagName
                );
                if (siblings.length > 1) {
                  part += `:nth-of-type(${siblings.indexOf(el) + 1})`;
                }
              }
              parts.unshift(part);
              const candidate = parts.join(" > ");
              if (isUniqueSelector(candidate, targetEl)) return candidate;
              el = parent;
            }
            return parts.join(" > ");
          }

          function getSelector(targetEl) {
            const withClass = buildSelector(targetEl, true);
            if (withClass && withClass.length <= 512) return withClass;
            const tagOnly = buildSelector(targetEl, false);
            if (tagOnly && tagOnly.length <= 512) return tagOnly;
            return withClass;
          }

          function positionBox(target) {
            const r = target.getBoundingClientRect();
            box.style.display = "block";
            box.style.top = r.top + "px";
            box.style.left = r.left + "px";
            box.style.width = r.width + "px";
            box.style.height = r.height + "px";
          }

          const blockPointer = (e) => {
            e.preventDefault();
            e.stopPropagation();
          };

          const onHover = (e) => {
            const target = resolvePickTarget(document.elementFromPoint(e.clientX, e.clientY));
            if (!target) return;
            currentTarget = target;
            positionBox(target);
          };

          const onScroll = () => {
            if (!currentTarget) return;
            positionBox(currentTarget);
          };

          const onClick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            const target = resolvePickTarget(document.elementFromPoint(e.clientX, e.clientY));
            if (!target) return;
            const selector = getSelector(target);
            cleanup();
            if (selector) {
              chrome.runtime.sendMessage(
                {
                  type: "picked",
                  selector,
                  tag: target.tagName.toLowerCase(),
                },
                (res) => {
                  if (chrome.runtime.lastError || (res && !res.ok)) {
                    console.warn(
                      "[Dark Inverter] Failed to save picked element:",
                      res?.error || chrome.runtime.lastError?.message || "Unknown error"
                    );
                  }
                }
              );
            }
          };

          const onKey = (e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              cleanup();
            }
          };

          document.addEventListener("pointerdown", blockPointer, true);
          document.addEventListener("mousedown", blockPointer, true);
          document.addEventListener("click", onClick, true);
          document.addEventListener("mouseover", onHover, true);
          document.addEventListener("keydown", onKey, true);
          document.addEventListener("scroll", onScroll, true);
        },
      });
      window.close();
    } catch {
      setRuleHint("Cannot pick elements on this page");
    }
  });

  manageBtn.addEventListener("click", async () => {
    await chrome.runtime.openOptionsPage();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.darkSites || changes.contrastLevel || changes.overrides) {
      scheduleRefresh(150);
    }
  });

  refreshState();
})();
