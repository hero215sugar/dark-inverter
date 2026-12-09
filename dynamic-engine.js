// dynamic-engine.js — Semantic CSS Dynamic Theme Engine (zero filter on body/html) + WCAG Auto-Contrast Guard.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.DarkInverterDynamic = api;
})(typeof globalThis !== "undefined" ? globalThis : self, function () {
  "use strict";

  const BORDER_COLOR_LONGHANDS = new Set(["border-top-color", "border-right-color", "border-bottom-color", "border-left-color"]);
  const INLINE_COLOR_PROPS = [
    ["background-color", "bg"],
    ["color", "text"],
    ["-webkit-text-fill-color", "text"],
    ["caret-color", "text"],
    ["border-color", "border"],
    ["border-top-color", "border"],
    ["border-right-color", "border"],
    ["border-bottom-color", "border"],
    ["border-left-color", "border"],
    ["outline-color", "ring"],
    ["fill", "text"],
    ["stroke", "border"],
    ["stop-color", "bg"],
    ["flood-color", "bg"],
  ];

  // SVG presentation attributes (fill="#000" etc.) are rewritten through a per-element custom property
  // and a zero-specificity rule: it beats the attribute (which counts as specificity-0 author CSS placed
  // first) yet still loses to every page rule, so :hover/state rules keep working. Fully reversible.
  const SVG_NS = "http://www.w3.org/2000/svg";
  const SVG_COLOR_ATTRS = ["fill", "stroke", "stop-color", "flood-color"];
  // svg:not([fill]) catches icons that never set a fill and so paint in SVG's default black (Google Drive's
  // sidebar): no stylesheet or attribute declares that black, so nothing else can rewrite it.
  const SVG_ATTR_SELECTOR = "[fill], [stroke], [stop-color], [flood-color], svg:not([fill])";
  const SVG_DEFAULT_BLACK = "rgb(0, 0, 0)";
  const SVG_SKIP_VALUES = new Set(["none", "currentcolor", "inherit", "transparent", "context-fill", "context-stroke"]);
  const SVG_ICON_MAX_PX = 40; // smaller side at or below this: glyph/icon (text role); above: artwork (bg role)
  const MAX_SVG_SCAN = 3000;
  // Floating surfaces lifted off the canvas in a dark target (see elevateFloatingSurfaces)
  const FLOATING_SELECTOR =
    'dialog, [role="dialog"], [role="alertdialog"], [role="tooltip"], [role="menu"], [role="listbox"], ' +
    '[class*="tooltip" i], [class*="popover" i], [class*="popup" i], [class*="dropdown-menu" i], [class*="flyout" i]';
  const MAX_FLOATING_SCAN = 200;
  const ELEVATED_SURFACE = "rgb(40, 40, 40)"; // #282828, the menu/tooltip surface of YouTube's and Google's dark themes
  const CANVAS_LEVEL_LUMINANCE = 0.0125; // about #1c1c1c: darker surfaces are indistinguishable from the canvas

  // Media-aware Auto-Contrast: text whose ancestors are all transparent is hit-tested to find what is
  // painted beneath it (layout is clean during the read phase, so this costs no forced reflow)
  const MAX_HIT_TESTS = 150;
  // White labels on vivid accents (prefersWhiteText): accents up to this luminance carry white at 3:1 or more
  const WHITE_TEXT_ACCENT_MAX_LUMINANCE = 0.3;
  const ACCENT_MIN_CHROMA = 96;
  // Largest box (and ancestor distance) whose background is darkened behind white text: badges and buttons
  const CHIP_MAX_WIDTH = 360;
  const CHIP_MAX_HEIGHT = 72;
  const CHIP_MAX_DEPTH = 5;
  const MEDIA_TAGS = new Set(["IMG", "VIDEO", "CANVAS", "PICTURE", "IFRAME", "EMBED", "OBJECT", "IMAGE"]);
  const MEDIA_UNDER = Object.freeze({ media: true });
  // Player chrome (YouTube controls, inline hover previews) is drawn over video: never recolor it.
  // Engine-only list: Invert mode's VIDEO_PLAYER_SELECTOR must not gain nested matches (double inversion).
  const PLAYER_UI_SELECTOR = '[class^="ytp-"], [class*=" ytp-"], ytd-video-preview, #inline-preview-player';
  const SVG_RULES_CSS = SVG_COLOR_ATTRS.map(
    (a) => `:where([data-dark-inverter-${a}]) { ${a}: var(--dark-inverter-${a}); }`
  ).join("\n");

  const TEXT_INPUT_TYPES = new Set([
    "", "text", "search", "email", "url", "tel", "password", "number", "date", "time", "datetime-local",
  ]);

  // `font` matters for translated pages: Chrome/Google Translate move every text run into
  // <font><font>, which leaves the original element with no direct text to measure.
  const CONTRAST_TARGET_SELECTOR =
    "a, p, span, div, li, td, th, h1, h2, h3, h4, h5, h6, label, button, small, strong, em, code, dt, dd, input, textarea, select, [contenteditable], " +
    "font, b, i, u, s, mark, abbr, cite, q, sub, sup, time, kbd, samp, var, del, ins, bdi, pre, blockquote, figcaption, caption, legend, summary";

  const MAX_CONTRAST_SCAN = 3000;
  const MAX_INLINE_SCAN = 2000;

  function buildBaseDynamicCSS(targetTheme) {
    if (targetTheme === "skip") return "";
    if (targetTheme === "light") {
      return [
        'html[data-dark-inverter-dynamic="light"] { background-color: #fafafa; color: #171717; color-scheme: light; }',
        ':where(html[data-dark-inverter-dynamic="light"] body) { background-color: #fafafa; color: #171717; }',
        ':where(html[data-dark-inverter-dynamic="light"] a) { color: #174bbe; }',
        ':where(html[data-dark-inverter-dynamic="light"] input, html[data-dark-inverter-dynamic="light"] textarea, html[data-dark-inverter-dynamic="light"] select) { background-color: #ffffff; color: #171717; caret-color: #171717; border-color: #cccccc; }',
        ':where(html[data-dark-inverter-dynamic="light"] input::placeholder, html[data-dark-inverter-dynamic="light"] textarea::placeholder) { color: #575757; opacity: 1; }',
        SVG_RULES_CSS,
      ].join("\n");
    }
    return [
      'html[data-dark-inverter-dynamic="dark"] { background-color: #131313; color: #e4e4e4; color-scheme: dark; }',
      'html[data-dark-inverter-dynamic="dark"] iframe { color-scheme: normal; }',
      ':where(html[data-dark-inverter-dynamic="dark"] body) { background-color: #131313; color: #e4e4e4; }',
      ':where(html[data-dark-inverter-dynamic="dark"] a) { color: #7cb4ff; }',
      ':where(html[data-dark-inverter-dynamic="dark"] input, html[data-dark-inverter-dynamic="dark"] textarea, html[data-dark-inverter-dynamic="dark"] select) { background-color: #1e1e1e; color: #e4e4e4; caret-color: #e4e4e4; border-color: #3a3a3a; }',
      ':where(html[data-dark-inverter-dynamic="dark"] input::placeholder, html[data-dark-inverter-dynamic="dark"] textarea::placeholder) { color: #ababab; opacity: 1; }',
      SVG_RULES_CSS,
    ].join("\n");
  }

  function isTextFormControl(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") {
      const type = (el.getAttribute("type") || "").toLowerCase();
      return TEXT_INPUT_TYPES.has(type);
    }
    return Boolean(el.isContentEditable);
  }

  function compositeOver(fg, bg) {
    const a = fg.a ?? 1;
    return {
      r: Math.round(fg.r * a + bg.r * (1 - a)),
      g: Math.round(fg.g * a + bg.g * (1 - a)),
      b: Math.round(fg.b * a + bg.b * (1 - a)),
      a: 1,
    };
  }

  function hasDirectNonWhitespaceText(el) {
    if (!el || !el.childNodes) return false;
    for (const child of el.childNodes) {
      if (child.nodeType === 3 && child.data && child.data.trim().length > 0) {
        return true;
      }
    }
    return false;
  }

  function createDynamicEngine({ doc, win, colorEngine, domProcessor, getComputedStyleFn, fetchCss }) {
    const d = doc || document;
    const w = win || (typeof window !== "undefined" ? window : null);
    const getCS = getComputedStyleFn || ((el) => getComputedStyle(el));
    const fetchExternalCss = fetchCss || (async () => ({ ok: false }));

    let active = false;
    // "dark" | "light" | "skip" (page already has the wanted theme: leave it untouched)
    let targetTheme = "dark";
    let themeDetectedWithBody = false;
    let preferTheme = "dark"; // site mode "dynamic" -> "dark", "light" -> "light"
    let detectNative = true; // skip pages that already have preferTheme
    let hintSelectors = [];
    let lastDetection = null;
    let contrastLevel = "AAA"; // "off" | "AA" | "AAA"
    let sheetTextContrast = 7;
    let runId = 0;

    let baseStyleEl = null;
    const processedSources = new Map(); // source Node -> { raw, href, loaded, inFlightHref, styleEl }
    const injectedShadowStyles = new Set(); // <style> inside shadow roots
    const savedInlineProps = new Map(); // Element -> Map<prop, { hadVal, value, priority }>
    const savedContrastColors = new Map(); // Element -> { hadColor, value, priority }
    // Constructable / adopted stylesheets (document.adoptedStyleSheets and shadow roots): each source sheet
    // gets ONE rewritten override sheet, spliced in right after it so it wins the cascade by position and
    // is shared by every root that adopts the same source (Reddit/Lit components share sheets widely).
    let adoptedOverrides = new WeakMap(); // source CSSStyleSheet -> { sig, override: CSSStyleSheet | null }
    const ownSheets = new WeakSet(); // override sheets created by this engine
    const adoptedRoots = new Set(); // Document / ShadowRoot whose adoptedStyleSheets we modified
    const trackedShadowRoots = new Set(); // ShadowRoots processed by the engine (even if initially empty)
    const ownStyleState = new WeakMap(); // Element -> style attribute right after our last inline write
    const savedSvgAttrs = new Map(); // SVG Element -> Map<attr, source attribute value we rewrote>
    let svgRuleRoots = new WeakSet(); // shadow roots that received the SVG attribute rules
    // Bundled site fixes (site-fixes.js): ":is(...)" lists — :is() parses forgivingly, so one stale
    // selector cannot break the rest
    let fixProtectSelector = ""; // filter-inverted by the site fix: never recolor inside
    let fixIgnoreInlineSelector = ""; // keep authored inline style / SVG color attributes

    function toIsList(list) {
      const items = Array.isArray(list) ? list.filter((x) => typeof x === "string" && x.trim()) : [];
      return items.length > 0 ? `:is(${items.join(", ")})` : "";
    }

    /** Applies bundled per-site fixes; returns true when they changed. */
    function setSiteFixes(fixes) {
      const nextProtect = toIsList(fixes && fixes.invert);
      const nextIgnore = toIsList(fixes && fixes.ignoreInline);
      const changed = nextProtect !== fixProtectSelector || nextIgnore !== fixIgnoreInlineSelector;
      fixProtectSelector = nextProtect;
      fixIgnoreInlineSelector = nextIgnore;
      return changed;
    }

    function safeClosest(el, sel) {
      try {
        return typeof el.closest === "function" ? el.closest(sel) : null;
      } catch {
        return null;
      }
    }

    function isInlineIgnored(el) {
      if (!fixIgnoreInlineSelector || !el || typeof el.matches !== "function") return false;
      try {
        return el.matches(fixIgnoreInlineSelector);
      } catch {
        return false;
      }
    }

    function isGuardOn() {
      return contrastLevel !== "off";
    }

    function cssOpts() {
      return { textContrast: sheetTextContrast };
    }

    /** Applies a new contrast level; returns true when already-rewritten stylesheets must be regenerated. */
    function setContrastLevel(level) {
      contrastLevel = colorEngine.normalizeContrastLevel(level);
      const nextSheet = colorEngine.stylesheetTextContrast(contrastLevel);
      const changed = nextSheet !== sheetTextContrast;
      sheetTextContrast = nextSheet;
      return changed;
    }

    function invalidateProcessedSources() {
      for (const entry of processedSources.values()) {
        if (entry) {
          entry.raw = undefined;
          entry.loaded = false;
          entry.inFlightHref = null;
        }
      }
    }

    function isOwnStyle(el) {
      return (
        el.hasAttribute("data-dark-inverter-dynamic") ||
        el.hasAttribute("data-dark-inverter-dynamic-base") ||
        el.hasAttribute("data-dark-inverter-shadow") ||
        el.hasAttribute("data-dark-inverter-fixes") ||
        el.hasAttribute("data-dark-inverter-override-style")
      );
    }

    function isProtectedElement(el) {
      if (!el || el.nodeType !== 1) return true;
      if (typeof el.closest === "function") {
        // User overrides: "invert" subtrees are filter-inverted and "none" ("Keep original") subtrees
        // stay untouched; "contrast" ("High contrast") intentionally stays eligible for Auto-Contrast.
        if (el.closest('[data-dark-inverter-override="invert"], [data-dark-inverter-override="none"]')) return true;
        if (domProcessor.VIDEO_PLAYER_SELECTOR && el.closest(domProcessor.VIDEO_PLAYER_SELECTOR)) {
          return true;
        }
        if (safeClosest(el, PLAYER_UI_SELECTOR)) return true;
        if (fixProtectSelector && safeClosest(el, fixProtectSelector)) return true;
      }
      return false;
    }

    function hasContrastOverrides(root) {
      if (!root) return false;
      if (root.nodeType === 1 && typeof root.closest === "function" && root.closest('[data-dark-inverter-override="contrast"]')) {
        return true;
      }
      try {
        if (typeof root.querySelector === "function") {
          return Boolean(root.querySelector('[data-dark-inverter-override="contrast"]'));
        }
        if (typeof root.querySelectorAll === "function") {
          return root.querySelectorAll('[data-dark-inverter-override="contrast"]').length > 0;
        }
      } catch {
        return false;
      }
      return false;
    }

    /**
     * Computed-style reader for theme detection that sees the page's ORIGINAL backgrounds:
     * inline background colors this engine rewrote (or nudged for contrast) are reported with
     * their saved original values so a light page is never misread as dark because of our own edits.
     */
    function detectionCS(el) {
      const c = getCS(el);
      const inline = savedInlineProps.get(el);
      const savedInline = inline && inline.get("background-color");
      const contrastSnap = savedContrastColors.get(el);
      const savedContrast = contrastSnap && contrastSnap["background-color"];
      const saved = savedInline || savedContrast;
      if (!saved) return c;
      return {
        colorScheme: c.colorScheme,
        backgroundColor: saved.hadVal ? saved.value : "rgba(0, 0, 0, 0)",
      };
    }

    function resolveTarget(pageIsDark) {
      if (preferTheme === "light") return detectNative && !pageIsDark ? "skip" : "light";
      return detectNative && pageIsDark ? "skip" : "dark";
    }

    function detectTargetTheme() {
      if (!detectNative) return preferTheme;
      // Until <body> exists only declarative signals are available; stay provisional (themeDetectedWithBody=false)
      const htmlEl = d.documentElement;
      const prevPreload = htmlEl ? htmlEl.getAttribute("data-dark-inverter-preload") : null;
      const prevDyn = htmlEl ? htmlEl.getAttribute("data-dark-inverter-dynamic") : null;
      const ownStyles = [];
      if (baseStyleEl) ownStyles.push(baseStyleEl);
      for (const entry of processedSources.values()) {
        if (entry && entry.styleEl) ownStyles.push(entry.styleEl);
      }
      const ownAdopted = [];
      const collectOwnAdopted = (root) => {
        const list = readAdoptedList(root);
        if (!list) return;
        for (const sheet of list) {
          if (ownSheets.has(sheet) && !sheet.disabled) ownAdopted.push(sheet);
        }
      };
      collectOwnAdopted(d);
      for (const root of adoptedRoots) {
        if (root !== d) collectOwnAdopted(root);
      }
      if (htmlEl) {
        if (prevPreload !== null) htmlEl.removeAttribute("data-dark-inverter-preload");
        if (prevDyn !== null) htmlEl.removeAttribute("data-dark-inverter-dynamic");
      }
      for (const s of ownStyles) s.disabled = true;
      for (const s of ownAdopted) {
        try { s.disabled = true; } catch {}
      }
      try {
        const verdict = domProcessor.detectPageTheme({
          doc: d,
          win: w,
          getCS: detectionCS,
          parseColor: colorEngine.parseColor,
          relativeLuminance: colorEngine.relativeLuminance,
          hintSelectors,
        });
        lastDetection = verdict;
        if (!verdict.decided) return preferTheme;
        if (d.body) themeDetectedWithBody = true;
        return resolveTarget(verdict.dark);
      } catch {
        return preferTheme;
      } finally {
        for (const s of ownStyles) s.disabled = false;
        for (const s of ownAdopted) {
          try { s.disabled = false; } catch {}
        }
        if (htmlEl) {
          if (prevPreload !== null) htmlEl.setAttribute("data-dark-inverter-preload", prevPreload);
          if (prevDyn !== null) htmlEl.setAttribute("data-dark-inverter-dynamic", prevDyn);
        }
      }
    }

    function getHostContainer() {
      return d.head || d.documentElement;
    }

    function ensureBaseStyle() {
      const container = getHostContainer();
      if (!container) return;
      if (!baseStyleEl) {
        baseStyleEl = d.createElement("style");
        baseStyleEl.setAttribute("data-dark-inverter-dynamic-base", "1");
        if (container.firstChild && typeof container.insertBefore === "function") {
          container.insertBefore(baseStyleEl, container.firstChild);
        } else {
          container.appendChild(baseStyleEl);
        }
      }
      baseStyleEl.textContent = buildBaseDynamicCSS(targetTheme);
    }

    /**
     * Inserts each rewritten <style> immediately after its source element so CSS cascade order
     * between site stylesheets (e.g. Sheet B setting background: transparent after Sheet A) is preserved.
     */
    function upsertTransformedStyle(sourceNode, transformedCss, fallbackContainer, isShadow) {
      const existing = processedSources.get(sourceNode) || {};
      if (!transformedCss) {
        if (existing.styleEl) {
          existing.styleEl.remove();
          injectedShadowStyles.delete(existing.styleEl);
        }
        existing.transformedCss = "";
        existing.styleEl = null;
        processedSources.set(sourceNode, existing);
        return;
      }

      let styleEl = existing.styleEl;
      const isNew = !styleEl;
      if (!styleEl) {
        styleEl = d.createElement("style");
        styleEl.setAttribute("data-dark-inverter-dynamic", "1");
        if (isShadow) injectedShadowStyles.add(styleEl);
      }

      if (styleEl.textContent !== transformedCss) {
        styleEl.textContent = transformedCss;
      }

      // Only insert on creation or if detached — keep positioned immediately after sourceNode
      if (isNew || !styleEl.parentNode) {
        if (
          sourceNode &&
          sourceNode.nodeType === 1 &&
          sourceNode.parentNode &&
          typeof sourceNode.parentNode.insertBefore === "function"
        ) {
          sourceNode.parentNode.insertBefore(styleEl, sourceNode.nextSibling || null);
        } else if (fallbackContainer) {
          fallbackContainer.appendChild(styleEl);
        }
      }

      existing.transformedCss = transformedCss;
      existing.styleEl = styleEl;
      processedSources.set(sourceNode, existing);
    }

    function serializeRulesWithImports(rules, visitedSheets = new Set()) {
      const out = [];
      for (const rule of Array.from(rules)) {
        if (rule && rule.styleSheet && !visitedSheets.has(rule.styleSheet)) {
          visitedSheets.add(rule.styleSheet);
          try {
            if (rule.styleSheet.cssRules) {
              out.push(serializeRulesWithImports(rule.styleSheet.cssRules, visitedSheets));
              continue;
            }
          } catch {
            // Cross-origin @import — skip safely
          }
        }
        if (rule && typeof rule.cssText === "string") {
          out.push(rule.cssText);
        }
      }
      return out.join("\n");
    }

    function inspectSheetAccess(linkEl) {
      if (!linkEl.sheet) {
        return { state: "pending", css: null };
      }
      try {
        const rules = linkEl.sheet.cssRules;
        if (!rules) return { state: "pending", css: null };
        return { state: "readable", css: serializeRulesWithImports(rules) };
      } catch {
        return { state: "cross-origin", css: null };
      }
    }

    function isSameOriginUrl(href) {
      try {
        const pageOrigin =
          (d.location && d.location.origin) ||
          (typeof location !== "undefined" && location.origin) ||
          "";
        if (!pageOrigin) return false;
        return new URL(href, pageOrigin).origin === pageOrigin;
      } catch {
        return false;
      }
    }

    /**
     * Cheap change signature for a <style> element. Including the CSSOM rule count catches CSS-in-JS
     * libraries (StyleX, Emotion, styled-components) that grow an empty <style> through insertRule().
     */
    function styleSignature(styleEl) {
      let count = -1;
      try {
        count = styleEl.sheet && styleEl.sheet.cssRules ? styleEl.sheet.cssRules.length : -1;
      } catch {
        count = -1;
      }
      return (styleEl.textContent || "").length + ":" + count;
    }

    function readStyleElementCss(styleEl) {
      // Prefer the live CSSOM (includes rules inserted via insertRule and same-origin @import content)
      try {
        if (styleEl.sheet && styleEl.sheet.cssRules) return serializeRulesWithImports(styleEl.sheet.cssRules);
      } catch {
        // Fall back to textContent
      }
      return styleEl.textContent || "";
    }

    /** Drops rewritten copies whose source <style>/<link> was removed and prunes disconnected nodes/roots. */
    function pruneDisconnectedSources() {
      for (const [src, entry] of Array.from(processedSources.entries())) {
        if (!src || src.nodeType !== 1 || src.isConnected !== false) continue;
        if (entry && entry.styleEl) {
          entry.styleEl.remove();
          injectedShadowStyles.delete(entry.styleEl);
        }
        processedSources.delete(src);
      }
      for (const el of Array.from(savedInlineProps.keys())) {
        if (el && el.isConnected === false) savedInlineProps.delete(el);
      }
      for (const el of Array.from(savedContrastColors.keys())) {
        if (el && el.isConnected === false) savedContrastColors.delete(el);
      }
      for (const el of Array.from(savedSvgAttrs.keys())) {
        if (el && el.isConnected === false) savedSvgAttrs.delete(el);
      }
      for (const root of Array.from(adoptedRoots)) {
        if (root !== d && root && root.host && root.host.isConnected === false) {
          adoptedRoots.delete(root);
        }
      }
      for (const root of Array.from(trackedShadowRoots)) {
        if (!root || (root.host && root.host.isConnected === false)) {
          trackedShadowRoots.delete(root);
        }
      }
    }

    function adoptedSheetSig(sheet) {
      let count = -1;
      let hash = 2166136261;
      let totalLen = 0;
      try {
        const rules = sheet.cssRules;
        if (rules) {
          count = rules.length;
          const limit = Math.min(count, 256);
          for (let i = 0; i < limit; i++) {
            const txt = rules[i] && typeof rules[i].cssText === "string" ? rules[i].cssText : "";
            totalLen += txt.length;
            for (let j = 0; j < txt.length; j += 4) {
              hash ^= txt.charCodeAt(j);
              hash = Math.imul(hash, 16777619);
            }
          }
          if (count > limit) {
            const last = rules[count - 1];
            const txt = last && typeof last.cssText === "string" ? last.cssText : "";
            totalLen += txt.length;
            for (let j = 0; j < txt.length; j += 4) {
              hash ^= txt.charCodeAt(j);
              hash = Math.imul(hash, 16777619);
            }
          }
        }
      } catch {
        count = -1;
      }
      return `${count}:${totalLen}:${hash >>> 0}:${targetTheme}:${sheetTextContrast}`;
    }

    function readAdoptedList(root) {
      try {
        const list = root && root.adoptedStyleSheets;
        return list && typeof list.length === "number" ? Array.from(list) : null;
      } catch {
        return null;
      }
    }

    function adoptedNeedsUpdate(root) {
      const list = readAdoptedList(root);
      if (!list) return false;
      for (let i = 0; i < list.length; i++) {
        const src = list[i];
        if (ownSheets.has(src)) continue;
        const rec = adoptedOverrides.get(src);
        if (!rec || rec.sig !== adoptedSheetSig(src)) return true;
        if (rec.override && list[i + 1] !== rec.override) return true;
      }
      return false;
    }

    function processAdoptedSheets(root) {
      if (targetTheme === "skip" || typeof CSSStyleSheet !== "function") return;
      const list = readAdoptedList(root);
      if (!list || list.length === 0) return;
      const next = [];
      for (const src of list) {
        if (ownSheets.has(src)) continue; // re-inserted below, right after its source
        next.push(src);
        let rec = adoptedOverrides.get(src);
        const sig = adoptedSheetSig(src);
        if (!rec || rec.sig !== sig) {
          let css = "";
          try {
            css = src.cssRules
              ? colorEngine.transformCssText(serializeRulesWithImports(src.cssRules), targetTheme, cssOpts())
              : "";
          } catch {
            css = "";
          }
          let override = rec ? rec.override : null;
          try {
            if (css) {
              if (!override) {
                override = new CSSStyleSheet();
                ownSheets.add(override);
              }
              override.replaceSync(css);
            } else if (override) {
              override.replaceSync("");
            }
          } catch {
            override = null;
          }
          rec = { sig, override };
          adoptedOverrides.set(src, rec);
        }
        if (rec.override) next.push(rec.override);
      }
      const same = next.length === list.length && next.every((sheet, i) => sheet === list[i]);
      if (same) return;
      try {
        root.adoptedStyleSheets = next;
        adoptedRoots.add(root);
      } catch {
        // Root rejected the list (e.g. sheet from another document) — leave the page untouched
      }
    }

    function removeAdoptedOverrides() {
      for (const root of adoptedRoots) {
        const list = readAdoptedList(root);
        if (!list) continue;
        try {
          root.adoptedStyleSheets = list.filter((sheet) => !ownSheets.has(sheet));
        } catch {
          // Ignore
        }
      }
      adoptedRoots.clear();
      adoptedOverrides = new WeakMap();
    }

    async function processStylesheetsInRoot(root, myRunId, isShadow) {
      if (targetTheme === "skip") return;
      if (!isShadow) pruneDisconnectedSources();
      const fallbackContainer = isShadow ? root : getHostContainer();
      if (!fallbackContainer) return;

      // 1. Inline <style> elements (also extract same-origin @import rules via s.sheet when available)
      const styleEls = root.querySelectorAll("style");
      for (const s of styleEls) {
        if (myRunId !== runId || !active) return;
        if (isOwnStyle(s)) continue;
        const sig = styleSignature(s);
        const text = s.textContent || "";
        const prev = processedSources.get(s);
        // Unchanged text (exact) and unchanged CSSOM rule count: nothing to do
        if (prev && prev.raw !== undefined && prev.sig === sig && prev.text === text) continue;
        const raw = readStyleElementCss(s);
        if (prev && prev.raw === raw) {
          prev.sig = sig;
          prev.text = text;
          continue;
        }
        const transformed = colorEngine.transformCssText(raw, targetTheme, cssOpts());
        upsertTransformedStyle(s, transformed, fallbackContainer, isShadow);
        const entry = processedSources.get(s);
        if (entry) {
          entry.raw = raw;
          entry.sig = sig;
          entry.text = text;
        }
      }

      // 2. <link rel="stylesheet"> elements
      const linkEls = root.querySelectorAll('link[rel~="stylesheet"]');
      const pendingFetches = [];
      for (const link of linkEls) {
        if (myRunId !== runId || !active) return;
        const href = link.href || link.getAttribute("href") || "";
        if (!href) continue;

        const prev = processedSources.get(link) || {};
        if (prev.href === href && (prev.loaded || prev.inFlightHref === href)) continue;

        const access = inspectSheetAccess(link);
        if (access.state === "readable") {
          const transformed = colorEngine.transformCssText(access.css, targetTheme, cssOpts());
          upsertTransformedStyle(link, transformed, fallbackContainer, isShadow);
          const entry = processedSources.get(link) || {};
          entry.href = href;
          entry.loaded = true;
          entry.inFlightHref = null;
          processedSources.set(link, entry);
        } else if (access.state === "pending") {
          // Stylesheet still downloading (same-origin or cross-origin) — wait for native load so
          // cross-origin links can be proxied once loaded and same-origin links read directly from CSSOM.
          if (!prev.loadListenerAttached && typeof link.addEventListener === "function") {
            prev.loadListenerAttached = true;
            processedSources.set(link, prev);
            link.addEventListener(
              "load",
              () => {
                prev.loadListenerAttached = false;
                if (active) processStylesheetsInRoot(root, runId, isShadow);
              },
              { once: true }
            );
          }
        } else if (access.state === "cross-origin" && /^https?:\/\//i.test(href)) {
          prev.href = href;
          prev.inFlightHref = href;
          processedSources.set(link, prev);
          pendingFetches.push(
            (async () => {
              try {
                const res = await fetchExternalCss(href);
                if (myRunId !== runId || !active) return;
                const entry = processedSources.get(link) || {};
                entry.inFlightHref = null;
                if (res && res.ok && typeof res.css === "string") {
                  const transformed = colorEngine.transformCssText(res.css, targetTheme, cssOpts());
                  upsertTransformedStyle(link, transformed, fallbackContainer, isShadow);
                  const updated = processedSources.get(link) || entry;
                  updated.href = href;
                  updated.loaded = true;
                  updated.inFlightHref = null;
                  updated.failed = null;
                  processedSources.set(link, updated);
                } else {
                  entry.failed = (res && res.error) || "fetch failed";
                  processedSources.set(link, entry);
                }
              } catch (err) {
                const entry = processedSources.get(link);
                if (entry) {
                  entry.inFlightHref = null;
                  entry.failed = (err && err.message) || "fetch failed";
                }
              }
            })()
          );
        }
      }

      if (pendingFetches.length > 0) {
        await Promise.allSettled(pendingFetches);
      }

      // 3. Adopted stylesheets (document.adoptedStyleSheets and shadow roots)
      if (myRunId !== runId || !active) return;
      processAdoptedSheets(root);
    }

    /**
     * Re-processes only what changed since the last pass: <style> elements whose CSSOM grew/shrank
     * (CSS-in-JS insertRule), sources removed from the page, and adopted sheet lists that were
     * replaced or whose rules changed. Called on page-world hook events and by a light poll.
     * Resolves to true when anything was re-processed.
     */
    async function checkSheetChanges() {
      if (!active || targetTheme === "skip") return false;
      const myRunId = runId;
      const dirtyRoots = new Set();
      for (const [src, entry] of Array.from(processedSources.entries())) {
        if (!src || src.nodeType !== 1) continue;
        if (src.isConnected === false) {
          dirtyRoots.add(d);
          continue;
        }
        if (src.tagName === "STYLE" && entry && entry.sig !== undefined && styleSignature(src) !== entry.sig) {
          dirtyRoots.add(typeof src.getRootNode === "function" ? src.getRootNode() : d);
        }
      }
      if (adoptedNeedsUpdate(d)) dirtyRoots.add(d);
      for (const root of Array.from(adoptedRoots)) {
        if (root !== d && root && root.host && root.host.isConnected === false) {
          adoptedRoots.delete(root);
          continue;
        }
        if (root !== d && adoptedNeedsUpdate(root)) dirtyRoots.add(root);
      }
      for (const root of Array.from(trackedShadowRoots)) {
        if (!root || (root.host && root.host.isConnected === false)) {
          trackedShadowRoots.delete(root);
          continue;
        }
        if (root !== d && !dirtyRoots.has(root) && adoptedNeedsUpdate(root)) dirtyRoots.add(root);
      }
      for (const root of dirtyRoots) {
        if (myRunId !== runId || !active) return false;
        const isShadow = root !== d && Boolean(root && root.host);
        if (root !== d && !isShadow) continue;
        await processStylesheetsInRoot(root, myRunId, isShadow);
      }
      return dirtyRoots.size > 0;
    }

    function restoreInlineStylesForElement(el) {
      const propMap = savedInlineProps.get(el);
      if (!propMap) return;
      for (const [prop, saved] of propMap.entries()) {
        if (saved.hadVal) {
          el.style.setProperty(prop, saved.value, saved.priority || "");
        } else {
          el.style.removeProperty(prop);
        }
      }
      savedInlineProps.delete(el);
      markOwnStyle(el);
    }

    function restoreContrastForElement(el) {
      const saved = savedContrastColors.get(el);
      if (!saved) return;
      for (const [prop, info] of Object.entries(saved)) {
        if (info.hadVal) {
          el.style.setProperty(prop, info.value, info.priority || "");
        } else {
          el.style.removeProperty(prop);
        }
      }
      el.removeAttribute("data-dark-inverter-contrast");
      savedContrastColors.delete(el);
      markOwnStyle(el);
    }

    function restoreProtectedElements() {
      // Restore contrast fixes BEFORE inline styles (contrast snapshots can hold rewritten inline values)
      for (const el of Array.from(savedContrastColors.keys())) {
        if (isProtectedElement(el)) restoreContrastForElement(el);
      }
      for (const el of Array.from(savedInlineProps.keys())) {
        if (isProtectedElement(el)) restoreInlineStylesForElement(el);
      }
      for (const el of Array.from(savedSvgAttrs.keys())) {
        if (isProtectedElement(el)) restoreSvgForElement(el);
      }
    }

    function rewriteInlineStyles(root) {
      if (!active || !root || targetTheme === "skip") return;
      const targets = [];
      if (root.nodeType === 1 && root.hasAttribute("style")) targets.push(root);
      if (typeof root.querySelectorAll === "function") {
        for (const el of root.querySelectorAll("[style]")) targets.push(el);
      }

      const brandShapes = new Map();
      let count = 0;
      for (const el of targets) {
        if (count >= MAX_INLINE_SCAN) break;
        if (isProtectedElement(el) || isInlineIgnored(el)) {
          restoreContrastForElement(el);
          restoreInlineStylesForElement(el);
          continue;
        }
        const contrastOwned = savedContrastColors.get(el);

        let changed = false;
        let propMap = savedInlineProps.get(el);

        for (const [prop, role] of INLINE_COLOR_PROPS) {
          if (contrastOwned && Object.prototype.hasOwnProperty.call(contrastOwned, prop)) continue;
          // Writing border-color also rewrote the four longhands; reading them back would record our
          // own output as the page's original (and restore it on teardown, after the shorthand)
          if (BORDER_COLOR_LONGHANDS.has(prop) && propMap && propMap.has("border-color")) continue;
          const val = el.style.getPropertyValue(prop);
          const saved = propMap ? propMap.get(prop) : null;
          if (!val) {
            if (saved) {
              propMap.delete(prop);
              if (propMap.size === 0) savedInlineProps.delete(el);
            }
            continue;
          }
          // Never transform our own output twice (refreshes re-visit the same subtree; a twice-mapped
          // color can flip back, e.g. a white tint becoming dark again)
          if (saved && saved.written === val) continue;
          const isSvgPaint = el.namespaceURI === SVG_NS && (prop === "fill" || prop === "stroke");
          const keepBrand =
            isSvgPaint &&
            ((/url\(/i.test(val) && isOnBrandShape(el, brandShapes)) ||
              isGlyphOnBrandShape(el, val, brandShapes));
          const opts = SVG_COLOR_ATTRS.includes(prop) ? colorEngine.paintOpts(cssOpts()) : cssOpts();
          const next = keepBrand ? val : colorEngine.transformValueColors(val, role, targetTheme, opts);
          if (next !== val) {
            const priority =
              typeof el.style.getPropertyPriority === "function"
                ? el.style.getPropertyPriority(prop)
                : "";
            if (!propMap) {
              propMap = new Map();
              savedInlineProps.set(el, propMap);
            }
            el.style.setProperty(prop, next, priority);
            // Store the browser-serialized form so the equality check above is exact
            const written = el.style.getPropertyValue(prop);
            if (!saved) {
              propMap.set(prop, { hadVal: true, value: val, priority, written });
            } else {
              // The page changed this inline color since our last pass: it is the new original
              saved.value = val;
              saved.priority = priority;
              saved.written = written;
            }
            changed = true;
          } else if (saved) {
            // The page replaced our value with one that needs no rewrite: it owns the property again
            propMap.delete(prop);
            if (propMap.size === 0) savedInlineProps.delete(el);
          }
        }
        // Custom properties defined inline (Instagram's chat widget sets its dark palette with
        // style="--ig-primary-background: 33, 35, 40"). Our own --dark-inverter-* variants are never sources.
        const customNames = [];
        for (let i = 0; i < el.style.length; i++) {
          const name = el.style[i];
          if (name.startsWith("--") && !name.startsWith("--dark-inverter-")) customNames.push(name);
        }
        for (const name of customNames) {
          const val = el.style.getPropertyValue(name);
          const saved = propMap ? propMap.get(name) : null;
          if (saved && saved.written === val) continue;
          const pairs = colorEngine.transformCustomProperty(name, val.trim(), targetTheme, cssOpts());
          if (!pairs) {
            if (saved) {
              propMap.delete(name);
              if (propMap.size === 0) savedInlineProps.delete(el);
            }
            continue;
          }
          const priority = typeof el.style.getPropertyPriority === "function" ? el.style.getPropertyPriority(name) : "";
          if (!propMap) {
            propMap = new Map();
            savedInlineProps.set(el, propMap);
          }
          for (const [prop, next] of pairs) {
            const prev = propMap.get(prop);
            el.style.setProperty(prop, next, priority);
            const written = el.style.getPropertyValue(prop);
            if (prop !== name) {
              // A per-role variant the page never had: removed again on restore
              if (prev) prev.written = written;
              else propMap.set(prop, { hadVal: false, written });
            } else if (prev) {
              prev.value = val;
              prev.priority = priority;
              prev.written = written;
            } else {
              propMap.set(prop, { hadVal: true, value: val, priority, written });
            }
          }
          changed = true;
        }
        if (changed) {
          count++;
          markOwnStyle(el);
        }
      }
    }

    /**
     * Remembers the style attribute right after our own write so the mutation observer can tell
     * our writes apart from the page's (otherwise every write would re-trigger a pass).
     */
    function markOwnStyle(el) {
      try {
        ownStyleState.set(el, el.getAttribute("style"));
      } catch {
        // Ignore
      }
    }

    function isOwnStyleState(el) {
      try {
        return ownStyleState.has(el) && ownStyleState.get(el) === el.getAttribute("style");
      } catch {
        return false;
      }
    }

    function svgRoleFor(attr, iconLike) {
      if (attr === "stop-color" || attr === "flood-color") return "bg";
      if (attr === "stroke") return iconLike ? "text" : "border";
      return iconLike ? "text" : "bg";
    }

    /** An icon-sized root <svg> with no fill anywhere it would inherit from, still painting default black. */
    function isDefaultBlackIcon(el, sizeCache) {
      if (!el.tagName || el.tagName.toLowerCase() !== "svg") return false;
      if (!isIconLikeSvg(el, sizeCache)) return false;
      try {
        return getCS(el).fill === SVG_DEFAULT_BLACK;
      } catch {
        return false;
      }
    }

    /** Icons/glyphs (small side <= 40px, or not laid out, e.g. sprite <symbol>s) use the text role. */
    function isIconLikeSvg(el, sizeCache) {
      const owner = (typeof el.closest === "function" && el.closest("svg")) || el;
      if (sizeCache.has(owner)) return sizeCache.get(owner);
      let iconLike = true;
      try {
        if (typeof owner.getBoundingClientRect === "function") {
          const r = owner.getBoundingClientRect();
          if (r && r.width > 0 && r.height > 0) iconLike = Math.min(r.width, r.height) <= SVG_ICON_MAX_PX;
        }
      } catch {
        // Keep the default
      }
      sizeCache.set(owner, iconLike);
      return iconLike;
    }

    /** Collects saturated brand shapes inside one <svg> (attribute or inline fill). */
    function getBrandShapes(owner, cache) {
      let shapes = cache.get(owner);
      if (shapes) return shapes;
      shapes = [];
      try {
        for (const s of owner.querySelectorAll('[fill], [style*="fill"]')) {
          const raw = s.getAttribute("fill") || (s.style && s.style.fill) || "";
          const sc = colorEngine.parseColor(raw);
          if (sc && sc.a >= 0.9 && colorEngine.isSaturatedColor(sc)) shapes.push(s);
          if (shapes.length >= 8) break;
        }
      } catch {
        // Keep empty
      }
      cache.set(owner, shapes);
      return shapes;
    }

    /** True when el is painted over a saturated brand shape of the same <svg> (document order + bbox). */
    function isOnBrandShape(el, cache) {
      const owner = typeof el.closest === "function" ? el.closest("svg") : null;
      if (!owner) return false;
      const shapes = getBrandShapes(owner, cache);
      if (shapes.length === 0) return false;
      let r;
      try {
        r = el.getBoundingClientRect();
      } catch {
        return false;
      }
      if (!r || r.width <= 0 || r.height <= 0) return false;
      for (const s of shapes) {
        if (s === el || s.contains(el)) continue;
        // Painted underneath: the shape comes first in document order (4 = DOCUMENT_POSITION_FOLLOWING)
        if (!(s.compareDocumentPosition(el) & 4)) continue;
        const b = s.getBoundingClientRect();
        if (!b || b.width <= 0 || b.height <= 0) continue;
        if (r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1) return true;
      }
      return false;
    }

    /**
     * A neutral glyph painted over a saturated shape of the same icon (YouTube's white play triangle on its red
     * rectangle, a white check on a blue badge) contrasts with that shape, not with the page: it keeps its color
     * in both themes. Only SVGs that hold a saturated fill pay for the (read-phase) geometry check.
     */
    function isGlyphOnBrandShape(el, value, cache) {
      const c = colorEngine.parseColor(value);
      if (!c || colorEngine.isSaturatedColor(c)) return false; // saturated paint already keeps its color
      return isOnBrandShape(el, cache);
    }

    function extractSvgUrlRef(val) {
      if (!val) return null;
      const m = /url\(\s*["']?#([^)"'\s]+)["']?\s*\)/i.exec(val);
      return m ? m[1] : null;
    }

    /** Gradient IDs in owner whose shapes sit solely on a saturated brand shape (including href inheritance). */
    function getBrandGradientIds(owner, brandShapes, gradCache) {
      let ids = gradCache.get(owner);
      if (ids) return ids;
      ids = new Set();
      if (getBrandShapes(owner, brandShapes).length === 0) {
        gradCache.set(owner, ids);
        return ids;
      }
      try {
        const grads = owner.querySelectorAll("linearGradient[id], radialGradient[id]");
        if (grads.length === 0) {
          gradCache.set(owner, ids);
          return ids;
        }
        const parentOf = new Map();
        for (const g of grads) {
          const href =
            g.getAttribute("href") ||
            (typeof g.getAttributeNS === "function" ? g.getAttributeNS("http://www.w3.org/1999/xlink", "href") : "") ||
            g.getAttribute("xlink:href") ||
            "";
          if (href && href[0] === "#") parentOf.set(g.id, href.slice(1));
        }
        const usedOnBrand = new Set();
        const usedOutsideBrand = new Set();
        for (const shape of owner.querySelectorAll('[fill*="url("], [stroke*="url("], [style*="url("]')) {
          const onBrand = isOnBrandShape(shape, brandShapes);
          const refs = [
            shape.getAttribute("fill"),
            shape.getAttribute("stroke"),
            shape.style && shape.style.fill,
            shape.style && shape.style.stroke,
          ];
          for (const raw of refs) {
            const id = extractSvgUrlRef(raw);
            if (!id) continue;
            if (onBrand) usedOnBrand.add(id);
            else usedOutsideBrand.add(id);
          }
        }
        for (let step = 0; step < 8; step++) {
          let grew = false;
          for (const id of Array.from(usedOnBrand)) {
            const p = parentOf.get(id);
            if (p && !usedOnBrand.has(p)) { usedOnBrand.add(p); grew = true; }
          }
          for (const id of Array.from(usedOutsideBrand)) {
            const p = parentOf.get(id);
            if (p && !usedOutsideBrand.has(p)) { usedOutsideBrand.add(p); grew = true; }
          }
          if (!grew) break;
        }
        for (const id of usedOnBrand) {
          if (!usedOutsideBrand.has(id)) ids.add(id);
        }
      } catch {
        // Keep empty
      }
      gradCache.set(owner, ids);
      return ids;
    }

    /** Neutral stops in a gradient painted over a saturated brand shape (Snoo's white face / dark mouth) stay authored. */
    function isStopOnBrandGradient(el, value, brandShapes, gradCache) {
      if (!el.tagName || el.tagName.toLowerCase() !== "stop") return false;
      const c = colorEngine.parseColor(value);
      if (!c || colorEngine.isSaturatedColor(c)) return false;
      const grad = typeof el.closest === "function" ? el.closest("linearGradient[id], radialGradient[id]") : null;
      const owner = grad && typeof grad.closest === "function" ? grad.closest("svg") : null;
      return Boolean(owner && getBrandGradientIds(owner, brandShapes, gradCache).has(grad.id));
    }

    /** The document gets the SVG rules from the base style; shadow roots need their own copy. */
    function ensureSvgRulesIn(el) {
      let rootNode = null;
      try {
        rootNode = typeof el.getRootNode === "function" ? el.getRootNode() : null;
      } catch {
        rootNode = null;
      }
      if (!rootNode || rootNode.nodeType !== 11 || svgRuleRoots.has(rootNode)) return;
      svgRuleRoots.add(rootNode);
      const st = d.createElement("style");
      st.setAttribute("data-dark-inverter-dynamic", "1");
      st.textContent = SVG_RULES_CSS;
      try {
        rootNode.appendChild(st);
        injectedShadowStyles.add(st);
      } catch {
        // Ignore
      }
    }

    function clearSvgAttr(el, attr) {
      el.style.removeProperty(`--dark-inverter-${attr}`);
      el.removeAttribute(`data-dark-inverter-${attr}`);
    }

    function restoreSvgForElement(el) {
      const saved = savedSvgAttrs.get(el);
      if (!saved) return;
      for (const attr of saved.keys()) clearSvgAttr(el, attr);
      savedSvgAttrs.delete(el);
      markOwnStyle(el);
    }

    function restoreSvgAttributes() {
      for (const el of Array.from(savedSvgAttrs.keys())) restoreSvgForElement(el);
      savedSvgAttrs.clear();
    }

    /** Batched read (attributes + one layout read per <svg>) then write pass over SVG color attributes. */
    function rewriteSvgAttributes(root) {
      if (!active || !root || targetTheme === "skip") return;
      const targets = [];
      if (root.nodeType === 1 && typeof root.matches === "function" && root.matches(SVG_ATTR_SELECTOR)) {
        targets.push(root);
      }
      if (typeof root.querySelectorAll === "function") {
        for (const el of root.querySelectorAll(SVG_ATTR_SELECTOR)) {
          if (targets.length >= MAX_SVG_SCAN) break;
          targets.push(el);
        }
      }
      // Elements we rewrote whose attribute the page has since removed no longer match the selector
      if (savedSvgAttrs.size > 0) {
        const listed = new Set(targets);
        for (const el of Array.from(savedSvgAttrs.keys())) {
          if (listed.has(el)) continue;
          if (el.isConnected === false) {
            savedSvgAttrs.delete(el);
          } else if (el === root || (typeof root.contains === "function" && root.contains(el))) {
            targets.push(el);
          }
        }
      }
      if (targets.length === 0) return;

      const sizeCache = new Map();
      const brandShapes = new Map();
      const brandGrads = new Map();
      const writes = [];
      const paint = colorEngine.paintOpts(cssOpts());
      for (const el of targets) {
        if (!el || el.namespaceURI !== SVG_NS) continue;
        if (isProtectedElement(el) || isInlineIgnored(el)) {
          if (savedSvgAttrs.has(el)) writes.push({ el, restore: true });
          continue;
        }
        const saved = savedSvgAttrs.get(el);
        for (const attr of SVG_COLOR_ATTRS) {
          const src = el.getAttribute(attr);
          const prev = saved ? saved.get(attr) : undefined;
          if (prev !== undefined && prev === src) continue; // already rewritten from this exact value
          let value = src === null ? "" : src.trim();
          if (src === null && attr === "fill" && targetTheme === "dark" && isDefaultBlackIcon(el, sizeCache)) {
            value = "#000";
          }
          const lower = value.toLowerCase();
          let next = null;
          if (value && !SVG_SKIP_VALUES.has(lower) && !lower.startsWith("url(") && !lower.startsWith("var(") &&
              !((attr === "fill" || attr === "stroke") && isGlyphOnBrandShape(el, value, brandShapes)) &&
              !(attr === "stop-color" && isStopOnBrandGradient(el, value, brandShapes, brandGrads))) {
            // Saturated colors take the "ring" (3:1) role in every paint attribute and SVG size (see
            // isSaturatedColor in color-engine.js): logo gradients' stop-colors and artwork keep their colors too
            const role = svgRoleFor(attr, isIconLikeSvg(el, sizeCache));
            const out = colorEngine.transformValueColors(value, role, targetTheme, paint);
            if (out && out !== value) next = out;
          }
          if (next !== null) writes.push({ el, attr, src, next });
          else if (prev !== undefined) writes.push({ el, attr, clear: true });
        }
      }

      for (const w of writes) {
        const el = w.el;
        if (w.restore) {
          restoreSvgForElement(el);
          continue;
        }
        let saved = savedSvgAttrs.get(el);
        if (w.clear) {
          clearSvgAttr(el, w.attr);
          if (saved) {
            saved.delete(w.attr);
            if (saved.size === 0) savedSvgAttrs.delete(el);
          }
        } else {
          if (!saved) {
            saved = new Map();
            savedSvgAttrs.set(el, saved);
          }
          el.style.setProperty(`--dark-inverter-${w.attr}`, w.next);
          el.setAttribute(`data-dark-inverter-${w.attr}`, "");
          saved.set(w.attr, w.src);
          ensureSvgRulesIn(el);
        }
        markOwnStyle(el);
      }
    }

    function restoreInlineStyles() {
      for (const el of Array.from(savedInlineProps.keys())) {
        restoreInlineStylesForElement(el);
      }
      savedInlineProps.clear();
    }

    /**
     * The color painted behind el's text. info (optional) receives { owner, depth }: the element whose opaque
     * background that is (an ancestor `depth` levels up, or a surface found by hit-testing), when nothing
     * translucent sits in between; owner is null otherwise.
     */
    function getEffectiveBackground(el, hitBudget, info) {
      const canvas =
        targetTheme === "light"
          ? { r: 250, g: 250, b: 250, a: 1 }
          : { r: 19, g: 19, b: 19, a: 1 };
      const layers = [];
      let cur = el;
      let base = canvas;
      let baseOwner = null;
      let depth = 0;
      let accumulatedAlpha = 0;
      let foundNonRootSurface = false;
      if (info) {
        info.owner = null;
        info.depth = 0;
      }

      while (cur && cur.nodeType === 1) {
        const isRootEl = cur === d.body || cur === d.documentElement;
        let cs;
        try {
          cs = getCS(cur);
        } catch {
          cs = null;
        }
        if (cs) {
          const parsed = colorEngine.parseColor(cs.backgroundColor);
          if (parsed && parsed.a > 0) {
            if (parsed.a >= 0.99) {
              base = { r: parsed.r, g: parsed.g, b: parsed.b, a: 1 };
              if (!isRootEl) baseOwner = cur;
              accumulatedAlpha = 1;
              if (!isRootEl) foundNonRootSurface = true;
              break;
            }
            layers.push(parsed);
            accumulatedAlpha = 1 - (1 - accumulatedAlpha) * (1 - parsed.a);
            // Once a solid/high-opacity card or sidebar (>= 70% opacity) is hit, stop walking
            // so a distant hero background-image on <body> does not disable contrast fixes inside cards.
            if (accumulatedAlpha >= 0.7) {
              if (!isRootEl) foundNonRootSurface = true;
              break;
            }
          }
          // Skip auto-contrast only when text sits directly over a photo/gradient without an opaque card behind it
          if (cs.backgroundImage && cs.backgroundImage !== "none") {
            return null;
          }
        }
        cur =
          cur.parentElement ||
          (typeof cur.getRootNode === "function" ? cur.getRootNode().host || null : null);
        depth++;
      }

      // No non-root ancestor painted an opaque surface (only transparent boxes down to body/html):
      // something that is NOT an ancestor may be painted under the text (thumbnail titles over images,
      // captions over video, positioned cards). Hit-test once.
      if (!foundNonRootSurface && hitBudget && hitBudget.left > 0) {
        const hit = {};
        const under = probeSurfaceUnder(el, hitBudget, hit);
        if (under === MEDIA_UNDER) return null;
        if (under) {
          base = under;
          baseOwner = hit.owner || null;
          depth = 0; // not an ancestor
        }
      }

      if (info && layers.length === 0) {
        info.owner = baseOwner;
        info.depth = depth;
      }
      let result = base;
      for (let i = layers.length - 1; i >= 0; i--) {
        result = compositeOver(layers[i], result);
      }
      return result;
    }

    /**
     * Looks at what is painted below el at its center. Returns MEDIA_UNDER for an image/video/canvas or
     * a url() background (contrast against pixels is unknowable: leave the text alone), the color of
     * the first opaque non-ancestor surface, or null when nothing useful was found.
     */
    function probeSurfaceUnder(el, hitBudget, info) {
      if (typeof el.getBoundingClientRect !== "function") return null;
      const rootNode = typeof el.getRootNode === "function" ? el.getRootNode() : d;
      const probeRoot =
        rootNode && typeof rootNode.elementsFromPoint === "function"
          ? rootNode
          : typeof d.elementsFromPoint === "function"
            ? d
            : null;
      if (!probeRoot) return null;
      let stack;
      try {
        const r = el.getBoundingClientRect();
        if (!r || r.width <= 0 || r.height <= 0) return null;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        if (w && w.innerWidth > 0 && w.innerHeight > 0) {
          if (cx < 0 || cy < 0 || cx > w.innerWidth || cy > w.innerHeight) return null;
        }
        if (hitBudget) hitBudget.left--;
        stack = probeRoot.elementsFromPoint(cx, cy);
      } catch {
        return null;
      }
      if (!stack || stack.length === 0) return null;
      const start = stack.indexOf(el);
      if (start === -1) return null; // covered by something else or off-screen
      for (let i = start + 1; i < stack.length; i++) {
        const below = stack[i];
        if (!below || below.nodeType !== 1) continue;
        if (below === d.body || below === d.documentElement) continue;
        if (typeof below.contains === "function" && below.contains(el)) continue; // ancestor: already walked
        if (below.tagName && MEDIA_TAGS.has(below.tagName.toUpperCase())) return MEDIA_UNDER;
        let cs;
        try {
          cs = getCS(below);
        } catch {
          continue;
        }
        if (cs.backgroundImage && cs.backgroundImage.indexOf("url(") !== -1) return MEDIA_UNDER;
        const bg = colorEngine.parseColor(cs.backgroundColor);
        if (bg && bg.a >= 0.99) {
          if (info) info.owner = below;
          return { r: bg.r, g: bg.g, b: bg.b, a: 1 };
        }
      }
      return null;
    }

    function snapshotContrastProps(el, props) {
      let snapshot = savedContrastColors.get(el);
      if (!snapshot) {
        snapshot = {};
        savedContrastColors.set(el, snapshot);
      }
      for (const prop of props) {
        if (Object.prototype.hasOwnProperty.call(snapshot, prop)) continue;
        const prevVal = el.style.getPropertyValue(prop);
        const prevPri = typeof el.style.getPropertyPriority === "function" ? el.style.getPropertyPriority(prop) : "";
        snapshot[prop] = { hadVal: Boolean(prevVal), value: prevVal, priority: prevPri };
      }
    }

    /**
     * Floating surfaces (tooltips, popovers, menus) whose light background was mapped to the page's own
     * dark canvas tone vanish into the page. Native dark themes lift them to an elevated surface instead;
     * do the same so their edge is visible again. Stored like a contrast fix (reversible, never re-read as
     * a page inline color, and restored before inline styles).
     */
    function elevateFloatingSurfaces(root) {
      if (targetTheme !== "dark" || !root) return;
      const list = [];
      try {
        if (root.nodeType === 1 && typeof root.matches === "function" && root.matches(FLOATING_SELECTOR)) list.push(root);
        if (typeof root.querySelectorAll === "function") {
          for (const el of root.querySelectorAll(FLOATING_SELECTOR)) {
            if (list.length >= MAX_FLOATING_SCAN) break;
            list.push(el);
          }
        }
      } catch {
        return;
      }
      const vw = (w && w.innerWidth) || 0;
      const vh = (w && w.innerHeight) || 0;
      const writes = [];
      for (const el of list) {
        if (isProtectedElement(el)) continue;
        let cs;
        try {
          cs = getCS(el);
        } catch {
          continue;
        }
        if (cs.display === "none" || (cs.position !== "absolute" && cs.position !== "fixed")) continue;
        const bg = colorEngine.parseColor(cs.backgroundColor);
        if (!bg || bg.a < 0.95) continue;
        if (colorEngine.relativeLuminance(bg.r, bg.g, bg.b) > CANVAS_LEVEL_LUMINANCE) continue; // already distinct
        if (vw > 0 && vh > 0 && typeof el.getBoundingClientRect === "function") {
          const r = el.getBoundingClientRect();
          if (r.width >= vw * 0.9 && r.height >= vh * 0.9) continue; // full-screen layer, not a floating card
        }
        writes.push(el);
      }
      for (const el of writes) {
        snapshotContrastProps(el, ["background-color"]);
        el.style.setProperty("background-color", ELEVATED_SURFACE, "important");
        if (!el.hasAttribute("data-dark-inverter-contrast")) el.setAttribute("data-dark-inverter-contrast", "elevated");
        markOwnStyle(el);
      }
    }

    function restoreContrastFixes() {
      for (const el of Array.from(savedContrastColors.keys())) {
        restoreContrastForElement(el);
      }
      savedContrastColors.clear();
    }

    /**
     * Dark neutral text on a vivid accent dark enough to carry white text (WCAG non-text level, 3:1): badges and
     * buttons are drawn with white labels natively (Reddit's orange badge, YouTube's red one). On a dark site in
     * Light mode the label was white and our text rule turned it dark; it goes back to white here.
     */
    function prefersWhiteText(fg, bg) {
      if (!fg || !bg || fg.a < 0.9) return false;
      if (Math.max(fg.r, fg.g, fg.b) - Math.min(fg.r, fg.g, fg.b) >= 24) return false; // colored text: keep
      if (colorEngine.relativeLuminance(fg.r, fg.g, fg.b) > 0.05) return false;
      const { s } = colorEngine.rgbToHsl(bg.r, bg.g, bg.b);
      if (s < 0.5 || Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b) < ACCENT_MIN_CHROMA) return false;
      return colorEngine.relativeLuminance(bg.r, bg.g, bg.b) <= WHITE_TEXT_ACCENT_MAX_LUMINANCE;
    }

    /**
     * The element whose background may be darkened behind white text: el itself when it paints an opaque
     * background, else the badge/button-sized box painting it (Reddit's badge holds its number in an inner
     * element). Never a page-sized surface.
     */
    function accentSurface(el, cs, bgInfo) {
      const own = colorEngine.parseColor(cs.backgroundColor);
      if (own && own.a >= 0.99) return el;
      const owner = bgInfo && bgInfo.owner;
      if (!owner || owner === d.body || owner === d.documentElement || isProtectedElement(owner)) return null;
      if (bgInfo.depth > CHIP_MAX_DEPTH) return null;
      try {
        const r = owner.getBoundingClientRect();
        if (!r || r.width <= 0 || r.height <= 0 || r.width > CHIP_MAX_WIDTH || r.height > CHIP_MAX_HEIGHT) return null;
      } catch {
        return null;
      }
      return owner;
    }

    /** Writes that put white text on a vivid accent (darkening the accent when needed), or null. */
    function planWhiteOnAccent(el, cs, isInput, bg, bgInfo, target) {
      const white = { r: 255, g: 255, b: 255, a: 1 };
      const formatted = colorEngine.formatColor(white);
      if (colorEngine.effectiveContrast(white, bg) >= target) return [{ el, isInput, formatted, formattedBg: null }];
      if (isInput) return null;
      const surface = accentSurface(el, cs, bgInfo);
      if (!surface) return null;
      const darker = colorEngine.ensureContrast(bg, white, target); // same hue, lower lightness
      if (colorEngine.effectiveContrast(white, darker) < target) return null;
      const formattedBg = colorEngine.formatColor(darker);
      if (surface === el) return [{ el, isInput, formatted, formattedBg }];
      return [{ el, isInput, formatted, formattedBg: null }, { el: surface, bgOnly: true, formattedBg }];
    }

    /**
     * Text that cannot reach the target on its element's own opaque background moves that background (same
     * hue) instead. Both ways are tried, keeping the text's polarity (background moves away from it) or flipping
     * the text (background moves the other way), and the smaller background change wins: YouTube's red badge
     * becomes a deeper red behind white text instead of pink behind black text.
     */
    function nudgeOwnBackground(fg, fixed, ownBg, target) {
      const lum = (c) => colorEngine.relativeLuminance(c.r, c.g, c.b);
      const fixedOnBg = colorEngine.compositeOver(fixed, ownBg);
      const opposite = lum(fixedOnBg) < lum(ownBg) ? { r: 255, g: 255, b: 255, a: 1 } : { r: 0, g: 0, b: 0, a: 1 };
      const bgL = colorEngine.rgbToHsl(ownBg.r, ownBg.g, ownBg.b).l;
      let best = null;
      for (const anchor of [fixedOnBg, opposite]) {
        const bg = colorEngine.ensureContrast(ownBg, anchor, target);
        const text = colorEngine.ensureContrast(fg, bg, target);
        if (colorEngine.effectiveContrast(text, bg) < target) continue;
        const delta = Math.abs(colorEngine.rgbToHsl(bg.r, bg.g, bg.b).l - bgL);
        if (!best || delta < best.delta) best = { bg, text, delta };
      }
      return best;
    }

    /**
     * Two-phase (pure read pass -> batched write pass) WCAG auto-contrast pass (AA or AAA, size-aware)
     * to prevent forced synchronous layout thrashing.
     */
    function runAutoContrast(root) {
      if (!active || !root || targetTheme === "skip") return;
      const guardOn = isGuardOn();
      const contrastOnly = !guardOn;
      if (contrastOnly && !hasContrastOverrides(root)) return;

      // Clear previous contrast overrides inside root before re-measuring so class/state changes
      // (e.g. deselecting a nudged colored button) evaluate against the page's updated styles.
      if (savedContrastColors.size > 0) {
        for (const el of Array.from(savedContrastColors.keys())) {
          if (el && el.isConnected === false) {
            savedContrastColors.delete(el);
          } else if (el === root || (typeof root.contains === "function" && root.contains(el))) {
            restoreContrastForElement(el);
          }
        }
      }
      // Before measuring text, so tooltip/menu text is checked against the lifted surface
      if (guardOn) elevateFloatingSurfaces(root);

      const scanRoots = [];
      if (contrastOnly) {
        if (root.nodeType === 1 && typeof root.closest === "function" && root.closest('[data-dark-inverter-override="contrast"]')) {
          scanRoots.push(root);
        } else if (typeof root.querySelectorAll === "function") {
          for (const el of root.querySelectorAll('[data-dark-inverter-override="contrast"]')) {
            scanRoots.push(el);
          }
        }
      } else {
        scanRoots.push(root);
      }

      const candidates = [];
      const seenCandidates = new Set();
      const addCandidate = (el) => {
        if (!el || seenCandidates.has(el)) return;
        seenCandidates.add(el);
        candidates.push(el);
      };
      for (const scanRoot of scanRoots) {
        if (scanRoot.nodeType === 1 && typeof scanRoot.matches === "function" && scanRoot.matches(CONTRAST_TARGET_SELECTOR)) {
          addCandidate(scanRoot);
        }
        if (typeof scanRoot.querySelectorAll === "function") {
          for (const el of scanRoot.querySelectorAll(CONTRAST_TARGET_SELECTOR)) {
            addCandidate(el);
          }
        }
        // Custom elements holding text directly (YouTube <yt-formatted-string>, Reddit <faceplate-*>)
        // cannot be matched by a CSS selector: find them through their text nodes.
        if (typeof d.createTreeWalker === "function" && (scanRoot.nodeType === 1 || scanRoot.nodeType === 11)) {
          try {
            const walker = d.createTreeWalker(scanRoot, 4 /* NodeFilter.SHOW_TEXT */);
            let visited = 0;
            let node;
            while ((node = walker.nextNode()) && visited++ < MAX_CONTRAST_SCAN * 4) {
              const parent = node.parentElement;
              if (!parent || seenCandidates.has(parent) || parent.tagName.indexOf("-") === -1) continue;
              if (!node.data || !node.data.trim()) continue;
              addCandidate(parent);
            }
          } catch {
            // Ignore
          }
        }
      }

      const pendingWrites = [];
      let checked = 0;
      const hitBudget = { left: MAX_HIT_TESTS };

      // Pure READ phase (zero DOM mutations)
      for (const el of candidates) {
        if (checked >= MAX_CONTRAST_SCAN) break;
        if (isProtectedElement(el)) continue;
        const isInput = isTextFormControl(el);
        if (!isInput && !hasDirectNonWhitespaceText(el)) continue;

        let cs;
        try {
          cs = getCS(el);
        } catch {
          continue;
        }
        if (cs.display === "none" || cs.visibility === "hidden") continue;

        // For form inputs, prefer -webkit-text-fill-color if set, else color
        const rawFg = (isInput && cs.webkitTextFillColor) || cs.color;
        const fg = colorEngine.parseColor(rawFg);
        if (!fg || fg.a < 0.2) continue;

        checked++;
        let bgInfo = {};
        let bg = getEffectiveBackground(el, null, bgInfo);
        if (!bg) continue;
        // WCAG 1.4.3 / 1.4.6: large text (>= 24px, or >= 18.66px bold) has a lower threshold.
        // Elements picked with "High contrast" enforce at least AAA clarity even if the page guard is Off/AA.
        const fontSize = parseFloat(cs.fontSize);
        const fontWeight = parseInt(cs.fontWeight, 10);
        let target = colorEngine.contrastTargetFor(contrastLevel, fontSize, fontWeight);
        if (safeClosest(el, '[data-dark-inverter-override="contrast"]')) {
          const boost = colorEngine.contrastTargetFor("AAA", fontSize, fontWeight);
          if (boost > target) target = boost;
        }
        if (target <= 0) continue;
        // Measure translucent text as rendered (composited over its background)
        let ratio = colorEngine.effectiveContrast(fg, bg);
        if (ratio >= target && !prefersWhiteText(fg, bg)) continue;
        // Failing text over a fully transparent ancestor chain: check what is really painted under it
        // (image/video -> leave alone; a positioned card -> measure against it). Capped per pass.
        if (ratio < target && hitBudget.left > 0) {
          bgInfo = {};
          bg = getEffectiveBackground(el, hitBudget, bgInfo);
          if (!bg) continue;
          ratio = colorEngine.effectiveContrast(fg, bg);
          if (ratio >= target && !prefersWhiteText(fg, bg)) continue;
        }
        if (prefersWhiteText(fg, bg)) {
          const plan = planWhiteOnAccent(el, cs, isInput, bg, bgInfo, target);
          if (plan) {
            pendingWrites.push(...plan);
            continue;
          }
          if (ratio >= target) continue; // white can't make it here: the readable dark text stays
        }

        const fixed = colorEngine.ensureContrast(fg, bg, target);
        const fixedRatio = colorEngine.effectiveContrast(fixed, bg);
        let formattedBg = null;
        if (fixedRatio < target) {
          // Unreachable by recoloring text alone (backgrounds with luminance ~0.10-0.30, e.g. saturated
          // red/blue buttons at AAA). If the element paints its own opaque background, nudge that
          // background's lightness (same hue) until the recolored text meets the target.
          const ownBg = colorEngine.parseColor(cs.backgroundColor);
          if (ownBg && ownBg.a >= 0.99 && !isInput) {
            const nudge = nudgeOwnBackground(fg, fixed, ownBg, target);
            if (nudge) {
              formattedBg = colorEngine.formatColor(nudge.bg);
              pendingWrites.push({ el, isInput, formatted: colorEngine.formatColor(nudge.text), formattedBg });
              continue;
            }
          }
        }
        if (fixedRatio <= ratio) continue; // never make it worse
        pendingWrites.push({ el, isInput, formatted: colorEngine.formatColor(fixed), formattedBg });
      }

      // Batched WRITE phase
      for (const { el, isInput, formatted, formattedBg, bgOnly } of pendingWrites) {
        if (bgOnly) {
          // The badge/button box behind white text (planWhiteOnAccent)
          snapshotContrastProps(el, ["background-color"]);
          el.style.setProperty("background-color", formattedBg, "important");
          if (!el.hasAttribute("data-dark-inverter-contrast")) el.setAttribute("data-dark-inverter-contrast", "1");
          markOwnStyle(el);
          continue;
        }
        const propsToSet = isInput
          ? ["color", "-webkit-text-fill-color", "caret-color"]
          : ["color"];
        const allProps = formattedBg ? [...propsToSet, "background-color"] : propsToSet;
        // Snapshot every property before its first write, including onto an existing snapshot (an
        // elevated surface already holds "background-color" and may now also get a text color)
        snapshotContrastProps(el, allProps);
        for (const prop of propsToSet) {
          el.style.setProperty(prop, formatted, "important");
        }
        if (formattedBg) el.style.setProperty("background-color", formattedBg, "important");
        el.setAttribute("data-dark-inverter-contrast", "1");
        markOwnStyle(el);
      }
    }

    /** Removes every rewritten <style> (document and shadow roots) while keeping source bookkeeping. */
    function removeTransformedStyles() {
      for (const entry of processedSources.values()) {
        if (entry && entry.styleEl) {
          entry.styleEl.remove();
          injectedShadowStyles.delete(entry.styleEl);
          entry.styleEl = null;
          entry.transformedCss = "";
        }
      }
      for (const st of injectedShadowStyles) st.remove();
      injectedShadowStyles.clear();
      svgRuleRoots = new WeakSet();
    }

    /** Applies theme preferences; returns true when they changed. */
    function setThemePrefs({ theme, detect, hints } = {}) {
      const nextPrefer = theme === "light" ? "light" : "dark";
      const nextDetect = detect !== false;
      const nextHints = Array.isArray(hints) ? hints.filter((h) => typeof h === "string" && h) : hintSelectors;
      const changed =
        nextPrefer !== preferTheme ||
        nextDetect !== detectNative ||
        nextHints.join("|") !== hintSelectors.join("|");
      preferTheme = nextPrefer;
      detectNative = nextDetect;
      hintSelectors = nextHints;
      return changed;
    }

    function applyTargetTheme(nextTheme) {
      runId++;
      targetTheme = nextTheme;
      if (d.documentElement) {
        d.documentElement.setAttribute("data-dark-inverter-dynamic", targetTheme);
      }
      ensureBaseStyle();
      removeTransformedStyles();
      removeAdoptedOverrides();
      invalidateProcessedSources();
      restoreContrastFixes();
      restoreInlineStyles();
      restoreSvgAttributes();
    }

    async function enable({ contrastLevel: level = "AAA", theme, detect, hints } = {}) {
      const myRunId = ++runId;
      if (setContrastLevel(level)) invalidateProcessedSources();
      setThemePrefs({ theme, detect, hints });

      if (!active) {
        targetTheme = detectTargetTheme();
        active = true;
      }

      if (d.documentElement) {
        d.documentElement.setAttribute("data-dark-inverter-dynamic", targetTheme);
      }
      ensureBaseStyle();
      if (targetTheme === "skip") return;

      await processStylesheetsInRoot(d, myRunId, false);
      if (myRunId !== runId || !active) return;

      if (d.body) {
        restoreProtectedElements();
        rewriteInlineStyles(d.body);
        rewriteSvgAttributes(d.body);
        if (isGuardOn() || hasContrastOverrides(d.body)) {
          runAutoContrast(d.body);
        } else {
          restoreContrastFixes();
        }
      }
    }

    async function refresh({
      contrastLevel: level = contrastLevel,
      theme,
      detect,
      hints,
      redetectTheme = false,
      rescanStylesheets = true,
      roots = null,
    } = {}) {
      if (!active) return;
      if ((theme !== undefined || detect !== undefined || hints !== undefined) &&
          setThemePrefs({
            theme: theme === undefined ? preferTheme : theme,
            detect: detect === undefined ? detectNative : detect,
            hints,
          })) {
        redetectTheme = true;
      }
      const prevLevel = contrastLevel;
      const sheetTargetChanged = setContrastLevel(level);
      if (prevLevel !== contrastLevel) {
        // Restore contrast fixes BEFORE inline styles so original inline colors are never overwritten
        restoreContrastFixes();
        roots = null;
      }
      if (sheetTargetChanged) {
        // Stylesheet text targets changed (AA <-> AAA): regenerate rewritten sheets and inline colors
        runId++;
        invalidateProcessedSources();
        restoreInlineStyles();
        restoreSvgAttributes();
        rescanStylesheets = true;
        roots = null;
      }

      if (redetectTheme || (d.body && !themeDetectedWithBody)) {
        const nextTheme = detectTargetTheme();
        if (nextTheme !== targetTheme) {
          applyTargetTheme(nextTheme);
          rescanStylesheets = true;
          roots = null;
        }
      }
      if (targetTheme === "skip") return;

      const myRunId = runId;
      if (rescanStylesheets) {
        await processStylesheetsInRoot(d, myRunId, false);
        if (myRunId !== runId || !active) return;
      }

      restoreProtectedElements();
      const targetRoots = Array.isArray(roots) && roots.length > 0 ? roots : d.body ? [d.body] : [];
      for (const r of targetRoots) {
        rewriteInlineStyles(r);
        rewriteSvgAttributes(r);
      }
      if (isGuardOn()) {
        for (const r of targetRoots) {
          runAutoContrast(r);
        }
      } else {
        restoreContrastFixes();
        for (const r of targetRoots) {
          if (hasContrastOverrides(r)) runAutoContrast(r);
        }
      }
    }

    /**
     * Cheap re-check used when the site toggles theme-related attributes: runs detection only and
     * re-processes the page only when the verdict actually changed. Resolves to true on change.
     */
    async function redetect() {
      if (!active) return false;
      const nextTheme = detectTargetTheme();
      if (nextTheme === targetTheme) return false;
      applyTargetTheme(nextTheme);
      await refresh({ rescanStylesheets: true });
      return true;
    }

    async function processShadowRoot(shadowRoot) {
      if (!active || !shadowRoot || targetTheme === "skip") return;
      trackedShadowRoots.add(shadowRoot);
      const myRunId = runId;
      await processStylesheetsInRoot(shadowRoot, myRunId, true);
      if (myRunId !== runId || !active) return;
      rewriteInlineStyles(shadowRoot);
      rewriteSvgAttributes(shadowRoot);
      if (isGuardOn() || hasContrastOverrides(shadowRoot)) {
        runAutoContrast(shadowRoot);
      }
    }

    function disable() {
      runId++;
      active = false;
      themeDetectedWithBody = false;
      lastDetection = null;
      if (d.documentElement) {
        d.documentElement.removeAttribute("data-dark-inverter-dynamic");
      }
      if (baseStyleEl) {
        baseStyleEl.remove();
        baseStyleEl = null;
      }
      for (const entry of processedSources.values()) {
        if (entry && entry.styleEl) entry.styleEl.remove();
      }
      processedSources.clear();
      for (const s of injectedShadowStyles) {
        s.remove();
      }
      injectedShadowStyles.clear();
      svgRuleRoots = new WeakSet();
      trackedShadowRoots.clear();
      removeAdoptedOverrides();
      restoreContrastFixes();
      restoreInlineStyles();
      restoreSvgAttributes();
    }

    return {
      enable,
      refresh,
      redetect,
      checkSheetChanges,
      isOwnStyleState,
      isProtectedElement,
      setSiteFixes,
      processShadowRoot,
      runAutoContrast,
      restoreContrastFixes,
      disable,
      getTargetTheme: () => targetTheme,
      getLastDetection: () => lastDetection,
      getContrastLevel: () => contrastLevel,
      isActive: () => active,
      getStats,
    };

    /** Read-only counters for the diagnostic log. */
    function getStats() {
      let rewritten = 0;
      let pending = 0;
      const failed = [];
      for (const entry of processedSources.values()) {
        if (!entry) continue;
        if (entry.styleEl) rewritten++;
        if (entry.inFlightHref) pending++;
        if (entry.failed && failed.length < 10) failed.push({ href: entry.href || "", error: entry.failed });
      }
      return {
        sources: processedSources.size,
        rewritten,
        pending,
        failed,
        shadowRoots: trackedShadowRoots.size,
        adoptedRoots: adoptedRoots.size,
        inlineRewrites: savedInlineProps.size,
        svgAttrRewrites: savedSvgAttrs.size,
        contrastFixes: savedContrastColors.size,
      };
    }
  }

  return {
    createDynamicEngine,
    buildBaseDynamicCSS,
  };
});
