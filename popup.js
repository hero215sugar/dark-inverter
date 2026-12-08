<<<<<<< HEAD
// popup.js — Extension action popup for toggling site dark mode, switching Dynamic/Invert/Light mode, "skip if already dark", contrast level (Off/AA/AAA), and element picker.
=======
// popup.js — Extension action popup for toggling site dark mode, switching Dynamic/Invert mode, per-site Auto-Contrast (Off/AA/AAA), and element picker.
>>>>>>> ce7813f (Your message here)
(function () {
  "use strict";

  const matcher = globalThis.DarkInverterMatcher;
  const toggleBtn = document.getElementById("toggle");
  const modeDynamicBtn = document.getElementById("modeDynamic");
  const modeInvertBtn = document.getElementById("modeInvert");
<<<<<<< HEAD
  const modeLightBtn = document.getElementById("modeLight");
  const detectBtn = document.getElementById("detect");
  const detectLabel = document.getElementById("detectLabel");
  const contrastLabel = document.getElementById("contrastLabel");
  const contrastValueEl = document.getElementById("contrastValue");
  const contrastResetBtn = document.getElementById("contrastReset");
  const contrastSlider = document.getElementById("contrastSlider");
  const contrastBtns = {
    off: document.getElementById("contrastOff"),
    AA: document.getElementById("contrastAA"),
    AAA: document.getElementById("contrastAAA"),
  };
=======
  const contrastOffBtn = document.getElementById("contrastOff");
  const contrastAABtn = document.getElementById("contrastAA");
  const contrastAAABtn = document.getElementById("contrastAAA");
>>>>>>> ce7813f (Your message here)
  const pickBtn = document.getElementById("pick");
  const manageBtn = document.getElementById("manage");
  const ruleInfoEl = document.getElementById("ruleInfo");

  let selectedMode = "dynamic";
<<<<<<< HEAD
  let refreshSeq = 0;
  let delayedRefreshTimer = null;
  let sliderSaveTimer = null;
  let activeSiteMatched = false;

  function scheduleRefresh(delayMs = 250) {
    if (delayedRefreshTimer) clearTimeout(delayedRefreshTimer);
    delayedRefreshTimer = setTimeout(() => {
      delayedRefreshTimer = null;
      refreshState();
    }, delayMs);
  }
=======
  let contrastLevel = "aa";
>>>>>>> ce7813f (Your message here)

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

  function formatContrastReadout(level) {
    if (level === "off") return "Off";
    const ratio = matcher.contrastLevelToRatio(level);
    if (level === "AA" || ratio === 4.5) return "4.5:1 · AA";
    if (level === "AAA" || ratio === 7) return "7.0:1 · AAA";
    return ratio >= 18 ? `${ratio.toFixed(1)}:1 · Max` : `${ratio.toFixed(1)}:1`;
  }

  function setContrastVisual(level, isSiteOverride) {
    const ratio = matcher.contrastLevelToRatio(level);
    const activeKey = level === "off" ? "off" : level === "AA" || ratio === 4.5 ? "AA" : level === "AAA" || ratio === 7 ? "AAA" : null;
    for (const [key, btn] of Object.entries(contrastBtns)) {
      btn.setAttribute("aria-pressed", key === activeKey ? "true" : "false");
    }
    contrastValueEl.textContent = formatContrastReadout(level);
    if (ratio > 0) {
      contrastSlider.value = String(Math.min(18, Math.max(3, ratio)));
    }
    contrastLabel.textContent = activeSiteMatched ? "Clarity (this site)" : "Clarity (global)";
    contrastResetBtn.hidden = !(activeSiteMatched && isSiteOverride);
  }

  function setContrastVisual(level) {
    contrastLevel = level;
    contrastOffBtn.setAttribute("aria-pressed", level === "off" ? "true" : "false");
    contrastAABtn.setAttribute("aria-pressed", level === "aa" ? "true" : "false");
    contrastAAABtn.setAttribute("aria-pressed", level === "aaa" ? "true" : "false");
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
<<<<<<< HEAD
    const seq = ++refreshSeq;
    const stored = await chrome.storage.local.get(["darkSites", "contrastLevel", "autoContrast"]);
    if (seq !== refreshSeq) return;
    const darkSites = stored.darkSites || [];
    const globalContrast = matcher.resolveContrastLevel(stored);
=======
    const { darkSites = [] } = await chrome.storage.local.get(["darkSites"]);
>>>>>>> ce7813f (Your message here)

    const tab = await getActiveTab();
    if (seq !== refreshSeq) return;
    if (!tab?.url || !matcher.isHttpUrl(tab.url)) {
      activeSiteMatched = false;
      setContrastVisual(globalContrast, false);
      toggleBtn.disabled = true;
      modeDynamicBtn.disabled = true;
      modeInvertBtn.disabled = true;
      modeLightBtn.disabled = true;
      detectBtn.disabled = true;
      pickBtn.disabled = true;
      setContrastVisual("aa");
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
    activeSiteMatched = active;
    setSwitchVisual(toggleBtn, active);

    const best = matcher.resolveSiteEntry ? matcher.resolveSiteEntry(darkSites, tab.url) : matched[0] || null;
    const settings = best ? { mode: best.mode, detect: best.detect, contrast: best.contrast } : null;
    const effectiveContrast = matcher.resolveContrastLevel(stored, settings ? settings.contrast : null);
    setContrastVisual(effectiveContrast, Boolean(settings && settings.contrast !== null));
    setModeVisual(settings ? settings.mode : selectedMode);
    detectBtn.disabled = !active;
    setSwitchVisual(detectBtn, settings ? settings.detect : true);

    const siteContrast = matcher.resolveSiteContrast(darkSites, tab.url);
    setContrastVisual(siteContrast || "aa");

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

<<<<<<< HEAD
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

  async function saveContrastChoice(level) {
    const tab = await getActiveTab();
    if (activeSiteMatched && tab?.url && matcher.isHttpUrl(tab.url)) {
      const { darkSites = [] } = await chrome.storage.local.get("darkSites");
      const updated = matcher.setSiteContrastForUrl(darkSites, tab.url, level);
      await chrome.storage.local.set({ darkSites: updated });
      return;
    }
    const nextGlobal = level === null ? "AAA" : level;
    await chrome.storage.local.set({ contrastLevel: nextGlobal });
  }

  for (const [level, btn] of Object.entries(contrastBtns)) {
    btn.addEventListener("click", async () => {
      setContrastVisual(level, activeSiteMatched);
      await saveContrastChoice(level);
    });
  }

  contrastSlider.addEventListener("input", () => {
    const val = Number(contrastSlider.value);
    const norm = matcher.normalizeSiteContrast(val);
    setContrastVisual(norm, activeSiteMatched);
    if (sliderSaveTimer) clearTimeout(sliderSaveTimer);
    sliderSaveTimer = setTimeout(() => {
      sliderSaveTimer = null;
      saveContrastChoice(norm);
    }, 80);
  });

  contrastSlider.addEventListener("change", async () => {
    if (sliderSaveTimer) {
      clearTimeout(sliderSaveTimer);
      sliderSaveTimer = null;
    }
    const val = Number(contrastSlider.value);
    const norm = matcher.normalizeSiteContrast(val);
    setContrastVisual(norm, activeSiteMatched);
    await saveContrastChoice(norm);
  });

  contrastResetBtn.addEventListener("click", async () => {
    await saveContrastChoice(null);
    await refreshState();
  });
=======
  async function onContrastSelect(level) {
    const tab = await getActiveTab();
    if (!tab?.url || !matcher.isHttpUrl(tab.url)) return;
    setContrastVisual(level);
    const { darkSites = [] } = await chrome.storage.local.get("darkSites");
    const updated = matcher.setSiteContrastForUrl(darkSites, tab.url, level);
    await chrome.storage.local.set({ darkSites: updated });
    try {
      await chrome.tabs.sendMessage(tab.id, { type: "sync" });
    } catch { /* content script not attached */ }
  }

  contrastOffBtn.addEventListener("click", () => onContrastSelect("off"));
  contrastAABtn.addEventListener("click", () => onContrastSelect("aa"));
  contrastAAABtn.addEventListener("click", () => onContrastSelect("aaa"));
>>>>>>> ce7813f (Your message here)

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
          let lockedTarget = null;
          let lockedSelector = "";
          let chooserBar = null;

          function cleanup() {
            box.remove();
            label.remove();
            if (chooserBar) chooserBar.remove();
            if (document.body) document.body.style.cursor = prevCursor;
            currentTarget = null;
            lockedTarget = null;
            lockedSelector = "";
            chooserBar = null;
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
            if (chooserBar && (el === chooserBar || chooserBar.contains(el))) return null;
            if (el.tagName === "DI-EMOJI" && el.parentElement) return el.parentElement;
            return el;
          }

          function commitPick(action) {
            const selector = lockedSelector;
            const tag = lockedTarget ? lockedTarget.tagName.toLowerCase() : "";
            cleanup();
            if (selector) {
              chrome.runtime.sendMessage(
                {
                  type: "picked",
                  selector,
                  tag,
                  action,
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
          }

          function showActionChooser(target, selector) {
            lockedTarget = target;
            lockedSelector = selector;
            positionBox(target);
            label.style.display = "none";
            if (document.body) document.body.style.cursor = prevCursor;

            const bar = document.createElement("div");
            bar.id = "dark-inverter-picker-chooser";
            Object.assign(bar.style, {
              position: "fixed",
              top: "12px",
              left: "50%",
              transform: "translateX(-50%)",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "8px 10px",
              background: "#181818",
              color: "#fff",
              border: "1px solid #444",
              borderRadius: "8px",
              boxShadow: "0 6px 24px rgba(0,0,0,0.45)",
              zIndex: "2147483647",
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontSize: "12px",
              pointerEvents: "auto",
            });

            const title = document.createElement("span");
            title.textContent = "Fix element:";
            Object.assign(title.style, { color: "#bbb", marginRight: "4px", whiteSpace: "nowrap" });
            bar.appendChild(title);

            const makeActionBtn = (text, tip, bg, onPress) => {
              const b = document.createElement("button");
              b.type = "button";
              b.textContent = text;
              b.title = tip;
              Object.assign(b.style, {
                background: bg,
                color: "#fff",
                border: "1px solid rgba(255,255,255,0.2)",
                borderRadius: "5px",
                padding: "5px 9px",
                fontSize: "12px",
                fontWeight: "500",
                cursor: "pointer",
                whiteSpace: "nowrap",
              });
              b.addEventListener("click", (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                onPress();
              });
              return b;
            };

            bar.appendChild(
              makeActionBtn(
                "1 · Invert",
                "Filter-invert this element (best for dark icons, wordmarks, canvases)",
                "#3b7cc0",
                () => commitPick("invert")
              )
            );
            bar.appendChild(
              makeActionBtn(
                "2 · Keep original",
                "Leave this element's original colors untouched",
                "#333",
                () => commitPick("keep")
              )
            );
            bar.appendChild(
              makeActionBtn(
                "3 · High contrast",
                "Boost text clarity on this element without inverting colors",
                "#2e6b4e",
                () => commitPick("contrast")
              )
            );
            bar.appendChild(
              makeActionBtn("Cancel", "Cancel (Esc)", "transparent", () => cleanup())
            );

            chooserBar = bar;
            document.documentElement.appendChild(bar);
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
            if (chooserBar && chooserBar.contains(e.target)) return;
            e.preventDefault();
            e.stopPropagation();
          };

          const onHover = (e) => {
            if (lockedTarget) return;
            const target = resolvePickTarget(document.elementFromPoint(e.clientX, e.clientY));
            if (!target) return;
            currentTarget = target;
            positionBox(target);
          };

          const onScroll = () => {
            const activeTarget = lockedTarget || currentTarget;
            if (!activeTarget) return;
            positionBox(activeTarget);
          };

          const onClick = (e) => {
            if (chooserBar && chooserBar.contains(e.target)) return;
            e.preventDefault();
            e.stopPropagation();
            if (lockedTarget) {
              cleanup();
              return;
            }
            const target = resolvePickTarget(document.elementFromPoint(e.clientX, e.clientY));
            if (!target) return;
            const selector = getSelector(target);
            if (!selector) {
              cleanup();
              return;
            }
            showActionChooser(target, selector);
          };

          const onKey = (e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              cleanup();
              return;
            }
            if (!lockedTarget) return;
            if (e.key === "1") { e.preventDefault(); e.stopPropagation(); commitPick("invert"); }
            else if (e.key === "2") { e.preventDefault(); e.stopPropagation(); commitPick("keep"); }
            else if (e.key === "3") { e.preventDefault(); e.stopPropagation(); commitPick("contrast"); }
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