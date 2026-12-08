<<<<<<< HEAD
// options.js — XSS-safe settings page supporting Dynamic/Invert modes, contrast level (Off/AA/AAA), subdomain/path/query/hash URL patterns, tags, exclude paths, inline editing, and element overrides.
=======
// options.js — XSS-safe settings page supporting Dynamic/Invert modes, per-site Auto-Contrast (Off/AA/AAA), subdomain/path/query/hash URL patterns, tags, exclude paths, inline editing, and element overrides.
>>>>>>> ce7813f (Your message here)
(function () {
  "use strict";

  const matcher = globalThis.DarkInverterMatcher;
<<<<<<< HEAD
  const contrastLevelSelect = document.getElementById("contrastLevelSelect");
  const smartIconsToggle = document.getElementById("smartIconsToggle");
=======
>>>>>>> ce7813f (Your message here)
  const addSiteForm = document.getElementById("addSiteForm");
  const newPatternInput = document.getElementById("newPattern");
  const newTagsInput = document.getElementById("newTags");
  const newModeSelect = document.getElementById("newMode");
  const newContrastSelect = document.getElementById("newContrast");
  const newExcludesInput = document.getElementById("newExcludes");
  const addErrorEl = document.getElementById("addError");
  const tagFilterEl = document.getElementById("tagFilter");
  const siteListEl = document.getElementById("siteList");
  const clearAllBtn = document.getElementById("clearAll");
  const addOverrideForm = document.getElementById("addOverrideForm");
  const ovOriginInput = document.getElementById("ovOrigin");
  const ovSelectorInput = document.getElementById("ovSelector");
  const ovActionSelect = document.getElementById("ovAction");
  const ovErrorEl = document.getElementById("ovError");
  const overrideListEl = document.getElementById("overrideList");

  let activeTagFilter = null;
  let editingPattern = null;
  let clearAllArmed = false;
  let sitesRenderSeq = 0;
  let overridesRenderSeq = 0;

  function resetClearAllArm() {
    if (!clearAllArmed) return;
    clearAllArmed = false;
    clearAllBtn.textContent = "Clear All Sites";
  }

  function showError(el, msg) {
    if (msg) {
      el.textContent = msg;
      el.hidden = false;
    } else {
      el.textContent = "";
      el.hidden = true;
    }
  }

  function createEmptyMessage(text) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = text;
    return p;
  }

  function formatModeLabel(mode) {
    if (mode === "invert") return "Invert";
    if (mode === "light") return "Light";
    return "Dynamic";
  }

  function formatContrastBadge(contrast) {
    if (contrast === null || contrast === undefined) return "";
    if (contrast === "off") return "Clarity Off";
    if (contrast === "AA") return "Clarity AA";
    if (contrast === "AAA") return "Clarity AAA";
    return `Clarity ${Number(contrast).toFixed(1)}:1`;
  }

  function parseExcludes(raw) {
    return matcher.normalizeExcludes(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
  }

  function collectAllTags(sites) {
    const map = new Map();
    for (const site of sites) {
      for (const tag of site.tags) {
        const key = tag.toLowerCase();
        if (!map.has(key)) map.set(key, tag);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }

  function renderTagFilter(sites) {
    const tags = collectAllTags(sites);
    tagFilterEl.replaceChildren();

    if (!tags.length) {
      activeTagFilter = null;
      tagFilterEl.hidden = true;
      return;
    }

    if (activeTagFilter && !tags.some((t) => t.toLowerCase() === activeTagFilter)) {
      activeTagFilter = null;
    }

    tagFilterEl.hidden = false;

    const makeChip = (label, filterKey) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-chip";
      btn.textContent = label;
      btn.setAttribute("aria-pressed", activeTagFilter === filterKey ? "true" : "false");
      btn.addEventListener("click", () => {
        activeTagFilter = filterKey;
        renderSites();
      });
      return btn;
    };

    tagFilterEl.appendChild(makeChip("All", null));
    for (const tag of tags) {
      tagFilterEl.appendChild(makeChip(tag, tag.toLowerCase()));
    }
  }

  function buildEditRow(site) {
    const form = document.createElement("form");
    form.className = "site-edit-form";
    form.noValidate = true;

    const row = document.createElement("div");
    row.className = "form-row";

    const patternWrap = document.createElement("div");
    patternWrap.className = "input-pattern";
    const patternInput = document.createElement("input");
    patternInput.type = "text";
    patternInput.value = site.pattern;
    patternInput.placeholder = "Domain or URL pattern (e.g. https://*.example.com/tag/*)";
    patternInput.setAttribute("aria-label", "Edit domain or URL pattern");
    patternWrap.appendChild(patternInput);

    const tagsWrap = document.createElement("div");
    tagsWrap.className = "input-tags";
    const tagsInput = document.createElement("input");
    tagsInput.type = "text";
    tagsInput.value = site.tags.join(", ");
    tagsInput.placeholder = "Tags (comma-separated)";
    tagsInput.setAttribute("aria-label", "Edit tags");
    tagsWrap.appendChild(tagsInput);

    const modeWrap = document.createElement("div");
    modeWrap.className = "input-mode";
    const modeSelect = document.createElement("select");
    modeSelect.setAttribute("aria-label", "Edit theme mode");
    for (const [val, label] of [
      ["dynamic", "Dynamic"],
      ["invert", "Invert"],
      ["light", "Light"],
    ]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = label;
      modeSelect.appendChild(opt);
    }
    modeSelect.value = matcher.normalizeMode(site.mode);
    modeWrap.appendChild(modeSelect);

    const contrastWrap = document.createElement("div");
    contrastWrap.className = "input-mode";
    const contrastSelect = document.createElement("select");
    contrastSelect.setAttribute("aria-label", "Edit contrast level");
    for (const [val, label] of [
      ["off", "Off"],
      ["aa", "AA"],
      ["aaa", "AAA"],
    ]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = label;
      contrastSelect.appendChild(opt);
    }
    contrastSelect.value = site.contrast || "aa";
    contrastWrap.appendChild(contrastSelect);

    row.appendChild(patternWrap);
    row.appendChild(tagsWrap);
    row.appendChild(modeWrap);
    row.appendChild(contrastWrap);
    form.appendChild(row);

    const excludesRow = document.createElement("div");
    excludesRow.className = "form-row";
    excludesRow.style.marginTop = "8px";
    const excludesWrap = document.createElement("div");
    excludesWrap.className = "input-excludes";
    const excludesInput = document.createElement("input");
    excludesInput.type = "text";
    excludesInput.value = (site.excludes || []).join(", ");
    excludesInput.placeholder = "Exclude (e.g. /private/*, admin.example.com, ?page=2)";
    excludesInput.setAttribute("aria-label", "Edit exclude patterns");
    excludesWrap.appendChild(excludesInput);
    excludesRow.appendChild(excludesWrap);
    form.appendChild(excludesRow);

    // Per-site clarity / contrast ratio override
    const clarityRow = document.createElement("div");
    clarityRow.className = "clarity-row";
    const clarityLabel = document.createElement("span");
    clarityLabel.textContent = "Clarity:";
    const claritySelect = document.createElement("select");
    claritySelect.setAttribute("aria-label", "Per-site clarity level");
    for (const [val, label] of [
      ["global", "Global default"],
      ["off", "Off"],
      ["AA", "AA (4.5:1)"],
      ["AAA", "AAA (7:1)"],
      ["custom", "Custom ratio"],
    ]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = label;
      claritySelect.appendChild(opt);
    }
    const claritySlider = document.createElement("input");
    claritySlider.type = "range";
    claritySlider.min = "3";
    claritySlider.max = "10";
    claritySlider.step = "0.5";
    claritySlider.setAttribute("aria-label", "Per-site target contrast ratio");
    const clarityReadout = document.createElement("span");
    clarityReadout.className = "clarity-readout";

    const initialContrast = matcher.normalizeSiteContrast(site.contrast);
    if (initialContrast === null) {
      claritySelect.value = "global";
      claritySlider.value = "7";
    } else if (initialContrast === "off" || initialContrast === "AA" || initialContrast === "AAA") {
      claritySelect.value = initialContrast;
      claritySlider.value = String(matcher.contrastLevelToRatio(initialContrast) || 7);
    } else {
      claritySelect.value = "custom";
      claritySlider.value = String(Math.min(10, Math.max(3, initialContrast)));
    }

    const syncClarityUi = () => {
      const isCustom = claritySelect.value === "custom";
      claritySlider.hidden = !isCustom;
      clarityReadout.hidden = !isCustom;
      clarityReadout.textContent = `${Number(claritySlider.value).toFixed(1)}:1`;
    };
    syncClarityUi();
    claritySelect.addEventListener("change", syncClarityUi);
    claritySlider.addEventListener("input", syncClarityUi);

    clarityRow.appendChild(clarityLabel);
    clarityRow.appendChild(claritySelect);
    clarityRow.appendChild(claritySlider);
    clarityRow.appendChild(clarityReadout);
    form.appendChild(clarityRow);

    // Skip pages that already have the target theme (dark for Dynamic/Invert, light for Light)
    const detectRow = document.createElement("label");
    detectRow.className = "detect-row";
    const detectInput = document.createElement("input");
    detectInput.type = "checkbox";
    detectInput.checked = site.detect !== false;
    const detectText = document.createElement("span");
    detectText.textContent = "Leave the page unchanged if it already has this theme";
    detectRow.appendChild(detectInput);
    detectRow.appendChild(detectText);
    form.appendChild(detectRow);

    const errorEl = document.createElement("p");
    errorEl.className = "error-msg";
    errorEl.setAttribute("role", "alert");
    errorEl.hidden = true;
    form.appendChild(errorEl);

    const controls = document.createElement("div");
    controls.className = "edit-controls";

    const subBtn = document.createElement("button");
    subBtn.type = "button";
    subBtn.className = "btn-secondary";
    subBtn.textContent = "*. Subdomains";
    subBtn.title = "Toggle subdomain wildcard (*.example.com)";
    subBtn.addEventListener("click", () => {
      const toggled = matcher.toggleSubdomainWildcard(patternInput.value);
      patternInput.value = toggled;
      showError(errorEl, "");
      patternInput.focus();
    });

    const buttons = document.createElement("div");
    buttons.className = "edit-buttons";

    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn-primary";
    saveBtn.textContent = "Save";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn-secondary";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => {
      editingPattern = null;
      renderSites();
    });

    buttons.appendChild(saveBtn);
    buttons.appendChild(cancelBtn);
    controls.appendChild(subBtn);
    controls.appendChild(buttons);
    form.appendChild(controls);

    form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        editingPattern = null;
        renderSites();
      }
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const parsed = matcher.parseSitePattern(patternInput.value);
      if (!parsed.ok) {
        showError(errorEl, parsed.error);
        patternInput.focus();
        return;
      }

      const nextTags = matcher.normalizeTags(tagsInput.value);
      const nextMode = matcher.normalizeMode(modeSelect.value);
      const nextContrast = contrastSelect.value;
      const nextExcludes = parseExcludes(excludesInput.value);
      const { darkSites = [] } = await chrome.storage.local.get("darkSites");
      const normalized = matcher.normalizeSites(darkSites);

      const conflict = normalized.some(
        (s) => s.pattern === parsed.normalized && s.pattern !== site.pattern
      );
      if (conflict) {
        showError(errorEl, "That URL pattern is already saved.");
        patternInput.focus();
        return;
      }

<<<<<<< HEAD
      const nextContrast =
        claritySelect.value === "global"
          ? null
          : claritySelect.value === "custom"
            ? matcher.normalizeSiteContrast(Number(claritySlider.value))
            : claritySelect.value;

      const nextEntry = {
        pattern: parsed.normalized,
        tags: nextTags,
        mode: nextMode,
        detect: detectInput.checked,
        contrast: nextContrast,
        excludes: nextExcludes,
      };
=======
      const nextEntry = { pattern: parsed.normalized, tags: nextTags, mode: nextMode, contrast: nextContrast, excludes: nextExcludes };
>>>>>>> ce7813f (Your message here)
      const idx = normalized.findIndex((s) => s.pattern === site.pattern);
      const updated =
        idx >= 0
          ? normalized.map((s, i) => (i === idx ? nextEntry : s))
          : [...normalized, nextEntry];

      editingPattern = null;
      if (
        activeTagFilter &&
        !nextTags.some((t) => t.toLowerCase() === activeTagFilter)
      ) {
        activeTagFilter = null;
      }
      await chrome.storage.local.set({ darkSites: updated });
      renderSites();
    });

    queueMicrotask(() => {
      patternInput.focus();
      patternInput.select();
    });

    return form;
  }

  function buildDisplayRow(site) {
    const main = document.createElement("div");
    main.className = "site-main";

    const patternSpan = document.createElement("span");
    patternSpan.className = "site-pattern";
    patternSpan.textContent = site.pattern;
    main.appendChild(patternSpan);

    const metaList = document.createElement("div");
    metaList.className = "tag-list";

    const modeBadge = document.createElement("span");
    modeBadge.className = "mode-badge";
    modeBadge.textContent = formatModeLabel(site.mode);
    metaList.appendChild(modeBadge);
    if (site.detect === false) {
      const forceBadge = document.createElement("span");
      forceBadge.className = "mode-badge";
      forceBadge.textContent = "Always apply";
      forceBadge.title = "Applied even when the page already has this theme";
      metaList.appendChild(forceBadge);
    }
    const clarityText = formatContrastBadge(site.contrast);
    if (clarityText) {
      const clarityBadge = document.createElement("span");
      clarityBadge.className = "mode-badge";
      clarityBadge.textContent = clarityText;
      clarityBadge.title = "Per-site clarity override";
      metaList.appendChild(clarityBadge);
    }

    const contrastBadge = document.createElement("span");
    contrastBadge.className = "mode-badge";
    contrastBadge.textContent = (site.contrast || "aa").toUpperCase();
    contrastBadge.title = "Contrast level";
    metaList.appendChild(contrastBadge);

    for (const tag of site.tags) {
      const chip = document.createElement("span");
      chip.className = "tag-chip";
      chip.textContent = tag;
      metaList.appendChild(chip);
    }

    if (site.excludes && site.excludes.length) {
      for (const ex of site.excludes) {
        const chip = document.createElement("span");
        chip.className = "exclude-chip";
        chip.textContent = ex;
        chip.title = "Excluded";
        metaList.appendChild(chip);
      }
    }

    main.appendChild(metaList);

    const actions = document.createElement("div");
    actions.className = "actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn-ghost";
    editBtn.textContent = "Edit";
    editBtn.setAttribute("aria-label", `Edit ${site.pattern}`);
    editBtn.addEventListener("click", () => {
      resetClearAllArm();
      editingPattern = site.pattern;
      renderSites();
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn-danger";
    removeBtn.textContent = "Remove";
    removeBtn.setAttribute("aria-label", `Remove ${site.pattern}`);
    removeBtn.addEventListener("click", async () => {
      resetClearAllArm();
      const { darkSites = [] } = await chrome.storage.local.get("darkSites");
      const updated = matcher
        .normalizeSites(darkSites)
        .filter((s) => s.pattern !== site.pattern);
      const deletingWhileEditingOther =
        Boolean(editingPattern) && editingPattern !== site.pattern;
      if (editingPattern === site.pattern) editingPattern = null;
      await chrome.storage.local.set({ darkSites: updated });
      if (deletingWhileEditingOther) {
        removeBtn.closest(".site")?.remove();
        renderTagFilter(updated);
        clearAllBtn.hidden = updated.length === 0;
      }
    });

    actions.appendChild(editBtn);
    actions.appendChild(removeBtn);

    return { main, actions };
  }

<<<<<<< HEAD
  async function renderPreferences() {
    const stored = await chrome.storage.local.get(["contrastLevel", "autoContrast", "smartIcons"]);
    const level = matcher.resolveContrastLevel(stored);
    // If a custom numeric global ratio was saved from the popup, show it cleanly in the select
    const customOpt = contrastLevelSelect.querySelector('option[data-custom="1"]');
    if (typeof level === "number") {
      const opt = customOpt || document.createElement("option");
      opt.dataset.custom = "1";
      opt.value = String(level);
      opt.textContent = `Custom (${level.toFixed(1)}:1)`;
      if (!customOpt) contrastLevelSelect.appendChild(opt);
      contrastLevelSelect.value = String(level);
    } else {
      if (customOpt) customOpt.remove();
      contrastLevelSelect.value = level;
    }
    const iconsOn = stored.smartIcons !== false;
    smartIconsToggle.classList.toggle("on", iconsOn);
    smartIconsToggle.setAttribute("aria-checked", iconsOn ? "true" : "false");
  }

=======
>>>>>>> ce7813f (Your message here)
  async function renderSites() {
    const seq = ++sitesRenderSeq;
    const { darkSites = [] } = await chrome.storage.local.get("darkSites");
    if (seq !== sitesRenderSeq) return;

    const sites = matcher.normalizeSites(darkSites);

    renderTagFilter(sites);
    siteListEl.replaceChildren();
    clearAllBtn.hidden = sites.length === 0;
    if (sites.length === 0) resetClearAllArm();

    if (!sites.length) {
      siteListEl.appendChild(createEmptyMessage("No sites saved."));
      return;
    }

    const visibleSites = activeTagFilter
      ? sites.filter((s) => s.tags.some((t) => t.toLowerCase() === activeTagFilter))
      : sites;

    if (!visibleSites.length) {
      siteListEl.appendChild(createEmptyMessage("No saved sites match this tag."));
      return;
    }

    for (const site of visibleSites) {
      const div = document.createElement("div");
      div.className = "site";
      if (editingPattern === site.pattern) {
        div.appendChild(buildEditRow(site));
      } else {
        const { main, actions } = buildDisplayRow(site);
        div.appendChild(main);
        div.appendChild(actions);
      }
      siteListEl.appendChild(div);
    }
  }

  async function renderOverrides() {
    const seq = ++overridesRenderSeq;
    const { overrides = {} } = await chrome.storage.local.get("overrides");
    if (seq !== overridesRenderSeq) return;

    overrideListEl.replaceChildren();

    if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
      overrideListEl.appendChild(
        createEmptyMessage("Old format detected. Clear storage and re-pick.")
      );
      return;
    }

    const origins = Object.keys(overrides).filter(
      (origin) => Array.isArray(overrides[origin]) && overrides[origin].length > 0
    );
    if (!origins.length) {
      overrideListEl.appendChild(
        createEmptyMessage('No overrides. Use "Pick element" in the popup.')
      );
      return;
    }

    for (const origin of origins) {
      const h3 = document.createElement("h3");
      h3.textContent = origin;
      overrideListEl.appendChild(h3);

      for (const item of overrides[origin]) {
        if (!item || typeof item.selector !== "string") continue;

        const div = document.createElement("div");
        div.className = "override";

        const selectorSpan = document.createElement("span");
        selectorSpan.className = "override-selector";
        selectorSpan.textContent = item.selector;
        selectorSpan.title = "Click to edit selector";
        selectorSpan.style.cursor = "pointer";
        selectorSpan.addEventListener("click", () => {
          const input = document.createElement("input");
          input.type = "text";
          input.value = item.selector;
          input.setAttribute("aria-label", `Edit selector ${item.selector}`);
          selectorSpan.replaceWith(input);
          input.focus();
          input.select();

          let done = false;
          const finish = async (saveChange) => {
            if (done) return;
            done = true;
            const nextSel = input.value.trim();
            if (saveChange && nextSel && nextSel.length <= 512 && nextSel !== item.selector) {
              let validSelector = true;
              try {
                document.createDocumentFragment().querySelector(nextSel);
              } catch {
                validSelector = false;
              }
              if (validSelector) {
                const { overrides: fresh = {} } = await chrome.storage.local.get("overrides");
                if (fresh && !Array.isArray(fresh) && Array.isArray(fresh[origin])) {
                  const target = fresh[origin].find((o) => o && o.selector === item.selector);
                  const duplicate = fresh[origin].some((o) => o && o.selector === nextSel);
                  if (target && !duplicate) {
                    target.selector = nextSel;
                    await chrome.storage.local.set({ overrides: fresh });
                    return;
                  }
                }
              } else {
                showError(ovErrorEl, "Invalid CSS selector syntax.");
              }
            }
            renderOverrides();
          };
          input.addEventListener("blur", () => finish(true), { once: true });
          input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); finish(true); }
            if (e.key === "Escape") { e.preventDefault(); finish(false); }
          });
        });
        div.appendChild(selectorSpan);

        const actions = document.createElement("div");
        actions.className = "actions";

        const actionSelect = document.createElement("select");
        actionSelect.className = "override-action";
        actionSelect.setAttribute("aria-label", `Action for override ${item.selector}`);
        for (const [val, label] of [
          ["invert", "Invert"],
          ["keep", "Keep original"],
          ["contrast", "High contrast"],
        ]) {
          const opt = document.createElement("option");
          opt.value = val;
          opt.textContent = label;
          actionSelect.appendChild(opt);
        }
        actionSelect.value =
          item.action === "keep" || item.action === "contrast" ? item.action : "invert";
        actionSelect.addEventListener("change", async () => {
          const { overrides: fresh = {} } = await chrome.storage.local.get("overrides");
          if (!fresh || Array.isArray(fresh) || !Array.isArray(fresh[origin])) return;
          const target = fresh[origin].find((o) => o && o.selector === item.selector);
          if (!target) return;
          target.action =
            actionSelect.value === "keep" || actionSelect.value === "contrast"
              ? actionSelect.value
              : "invert";
          await chrome.storage.local.set({ overrides: fresh });
        });
        actions.appendChild(actionSelect);

        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "toggle" + (item.enabled ? " on" : "");
        toggleBtn.setAttribute("role", "switch");
        toggleBtn.setAttribute("aria-checked", item.enabled ? "true" : "false");
        toggleBtn.setAttribute("aria-label", `Toggle override ${item.selector}`);
        toggleBtn.addEventListener("click", async () => {
          const { overrides: fresh = {} } = await chrome.storage.local.get("overrides");
          if (!fresh || Array.isArray(fresh) || !Array.isArray(fresh[origin])) return;
          const target = fresh[origin].find((o) => o && o.selector === item.selector);
          if (!target) return;
          target.enabled = !target.enabled;
          await chrome.storage.local.set({ overrides: fresh });
        });
        actions.appendChild(toggleBtn);

        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "btn-danger";
        rmBtn.textContent = "Remove";
        rmBtn.setAttribute("aria-label", `Remove override ${item.selector}`);
        rmBtn.addEventListener("click", async () => {
          const { overrides: fresh = {} } = await chrome.storage.local.get("overrides");
          if (!fresh || Array.isArray(fresh) || !Array.isArray(fresh[origin])) return;
          fresh[origin] = fresh[origin].filter((o) => o && o.selector !== item.selector);
          if (!fresh[origin].length) delete fresh[origin];
          await chrome.storage.local.set({ overrides: fresh });
        });
        actions.appendChild(rmBtn);

        div.appendChild(actions);
        overrideListEl.appendChild(div);
      }
    }
  }

<<<<<<< HEAD
  contrastLevelSelect.addEventListener("change", async () => {
    const level = matcher.resolveContrastLevel({ contrastLevel: contrastLevelSelect.value });
    await chrome.storage.local.set({ contrastLevel: level });
  });

  smartIconsToggle.addEventListener("click", async () => {
    const next = smartIconsToggle.getAttribute("aria-checked") !== "true";
    await chrome.storage.local.set({ smartIcons: next });
  });

=======
>>>>>>> ce7813f (Your message here)
  addSiteForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    resetClearAllArm();
    const parsed = matcher.parseSitePattern(newPatternInput.value);
    if (!parsed.ok) {
      showError(addErrorEl, parsed.error);
      newPatternInput.focus();
      return;
    }

    const tags = matcher.normalizeTags(newTagsInput.value);
    const mode = matcher.normalizeMode(newModeSelect.value);
    const contrast = newContrastSelect.value;
    const excludes = parseExcludes(newExcludesInput.value);
    const { darkSites = [] } = await chrome.storage.local.get("darkSites");
    const normalized = matcher.normalizeSites(darkSites);

    if (normalized.some((s) => s.pattern === parsed.normalized)) {
      showError(addErrorEl, "That URL pattern is already saved.");
      newPatternInput.focus();
      return;
    }

    showError(addErrorEl, "");
    newPatternInput.value = "";
    newTagsInput.value = "";
    newExcludesInput.value = "";
    editingPattern = null;
    if (activeTagFilter && !tags.some((t) => t.toLowerCase() === activeTagFilter)) {
      activeTagFilter = null;
    }
    await chrome.storage.local.set({
<<<<<<< HEAD
      darkSites: [...normalized, { pattern: parsed.normalized, tags, mode, detect: true, contrast: null, excludes }],
=======
      darkSites: [...normalized, { pattern: parsed.normalized, tags, mode, contrast, excludes }],
>>>>>>> ce7813f (Your message here)
    });
  });

  addOverrideForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const parsedOrigin = matcher.parseSitePattern(ovOriginInput.value);
    if (!parsedOrigin.ok) {
      showError(ovErrorEl, parsedOrigin.error);
      ovOriginInput.focus();
      return;
    }
    const selector = ovSelectorInput.value.trim();
    if (!selector || selector.length > 512) {
      showError(ovErrorEl, "Enter a valid CSS selector (1–512 characters).");
      ovSelectorInput.focus();
      return;
    }
    try {
      document.createDocumentFragment().querySelector(selector);
    } catch {
      showError(ovErrorEl, "Invalid CSS selector syntax.");
      ovSelectorInput.focus();
      return;
    }

    const { overrides: fresh = {} } = await chrome.storage.local.get("overrides");
    const nextOverrides =
      fresh && typeof fresh === "object" && !Array.isArray(fresh) ? fresh : {};
    const key = parsedOrigin.normalized;
    if (!Array.isArray(nextOverrides[key])) nextOverrides[key] = [];
    if (nextOverrides[key].some((o) => o && o.selector === selector)) {
      showError(ovErrorEl, "That selector is already saved for this site.");
      ovSelectorInput.focus();
      return;
    }

    showError(ovErrorEl, "");
    const action =
      ovActionSelect && (ovActionSelect.value === "keep" || ovActionSelect.value === "contrast")
        ? ovActionSelect.value
        : "invert";
    ovOriginInput.value = "";
    ovSelectorInput.value = "";
    nextOverrides[key].push({ selector, action, enabled: true });
    await chrome.storage.local.set({ overrides: nextOverrides });
  });

  clearAllBtn.addEventListener("click", async () => {
    if (!clearAllArmed) {
      clearAllArmed = true;
      clearAllBtn.textContent = "Confirm Clear All Sites";
      return;
    }
    resetClearAllArm();
    editingPattern = null;
    activeTagFilter = null;
    await chrome.storage.local.set({ darkSites: [] });
  });

  clearAllBtn.addEventListener("blur", resetClearAllArm);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.darkSites && !editingPattern) renderSites();
    if (changes.overrides) renderOverrides();
<<<<<<< HEAD
    if (changes.contrastLevel || changes.smartIcons) renderPreferences();
=======
>>>>>>> ce7813f (Your message here)
  });

  renderSites();
  renderOverrides();
})();