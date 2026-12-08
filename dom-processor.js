// dom-processor.js — Pure DOM helpers for emoji counter-inversion, video/background-image safety, theme detection, and Shadow DOM CSS.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.DarkInverterDom = api;
})(typeof globalThis !== "undefined" ? globalThis : self, function () {
  "use strict";

  // Note: SVG is intentionally excluded — modern UI icons are monochrome <svg>s that MUST invert with the page.
  const COUNTER_INVERTED_TAGS = new Set([
    "IMG",
    "CANVAS",
    "EMBED",
    "OBJECT",
    "VIDEO",
    "IFRAME",
  ]);

  const VIDEO_PLAYER_SELECTOR =
    ".html5-video-player, .video-js, .plyr, .jwplayer, .shaka-video-container, .flowplayer, .dplayer, .artplayer-app, .bpx-player-container, .vds-media";

  const SKIP_EMOJI_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEXTAREA",
    "INPUT",
    "SELECT",
    "OPTION",
    "TITLE",
    "SVG",
    "MATH",
    "CANVAS",
    "VIDEO",
    "AUDIO",
    "IFRAME",
    "EMBED",
    "OBJECT",
    "DI-EMOJI",
    "G-EMOJI",
    "TEMPLATE",
    "HEAD",
  ]);

  const BG_EXCLUDED_TAGS = new Set([
    "HTML",
    "BODY",
    "HEAD",
    "IMG",
    "VIDEO",
    "IFRAME",
    "CANVAS",
    "SVG",
    "EMBED",
    "OBJECT",
    "PICTURE",
    "SOURCE",
    "TRACK",
    "SCRIPT",
    "STYLE",
    "DI-EMOJI",
    "G-EMOJI",
  ]);

  const FLEX_OR_GRID_DISPLAYS = new Set([
    "flex",
    "inline-flex",
    "grid",
    "inline-grid",
  ]);

  const COUNTER_INVERTED_ANCESTOR_SELECTOR =
    `img, video, iframe, canvas, embed, object, g-emoji, di-emoji, [data-dark-inverter-bg], [data-dark-inverter-override="invert"], ${VIDEO_PLAYER_SELECTOR}`;

  const SKIP_EMOJI_ANCESTOR_SELECTOR =
    `[contenteditable="true"], [contenteditable=""], svg, di-emoji, g-emoji, [data-dark-inverter-bg], [data-dark-inverter-override="invert"], ${VIDEO_PLAYER_SELECTOR}`;

  const EMBEDDED_MEDIA_SELECTOR = "video, iframe, embed, object";

  // Fallback for Chromium < 112 without RegExp /v flag: distinguishes default-color vs text-default emojis and respects U+FE0E
  const FALLBACK_EMOJI_RE =
    /(?:[\u{1F1E6}-\u{1F1FF}]{2}|[#*0-9]\uFE0F\u20E3|(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F?)(?:\uFE0F|\p{Emoji_Modifier})?)*)(?!\uFE0E)/gu;

  let EMOJI_RE;
  try {
    // Primary Chromium 112+ regex: absorbs redundant trailing U+FE0F and never matches explicit U+FE0E monochrome presentation
    EMOJI_RE = new RegExp("\\p{RGI_Emoji}\\uFE0F?(?!\\uFE0E)", "gv");
  } catch {
    EMOJI_RE = FALLBACK_EMOJI_RE;
  }

  const companionTextNodes = new WeakSet();

  // Class tokens / attribute values sites use to declare their own theme (Tailwind `html.dark`,
  // Reddit `html.theme-dark`, YouTube `html[dark]`, Bootstrap `data-bs-theme`, GitHub `data-color-mode`, ...)
  const DARK_CLASS_TOKENS = new Set([
    "dark", "dark-mode", "darkmode", "dark-theme", "theme-dark", "mode-dark", "is-dark", "night-mode", "nightmode",
  ]);
  const LIGHT_CLASS_TOKENS = new Set([
    "light", "light-mode", "lightmode", "light-theme", "theme-light", "mode-light", "is-light",
  ]);
  const THEME_ATTRS = ["data-theme", "data-color-mode", "data-bs-theme", "data-mode", "data-color-scheme", "theme"];
  const SAMPLE_GRID = 4;
  const MEDIA_TAGS = new Set(["IMG", "VIDEO", "CANVAS", "PICTURE", "SVG", "IFRAME", "EMBED", "OBJECT"]);

  function readDeclaredTheme(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.tagName && el.tagName.toUpperCase() === "HTML" && el.hasAttribute("dark")) {
      const dv = (el.getAttribute("dark") || "").trim().toLowerCase();
      if (dv !== "false" && dv !== "0" && dv !== "off") return "dark";
    }
    for (const attr of THEME_ATTRS) {
      const v = (el.getAttribute(attr) || "").trim().toLowerCase();
      if (!v) continue;
      if (attr === "data-color-scheme") {
        const parsed = parseColorSchemeValue(v);
        if (parsed) return parsed;
        continue;
      }
      if (v === "dark" || v.startsWith("dark") || v.endsWith("-dark") || v === "night") return "dark";
      if (v === "light" || v.startsWith("light") || v.endsWith("-light") || v === "day") return "light";
    }
    const cls = el.classList ? Array.from(el.classList) : String(el.getAttribute("class") || "").split(/\s+/);
    let light = false;
    for (const token of cls) {
      const t = token.toLowerCase();
      if (DARK_CLASS_TOKENS.has(t)) return "dark";
      if (LIGHT_CLASS_TOKENS.has(t)) light = true;
    }
    return light ? "light" : null;
  }

  function parseColorSchemeValue(value) {
    const tokens = String(value || "").toLowerCase().split(/[\s,]+/).filter(Boolean);
    const hasDark = tokens.includes("dark");
    const hasLight = tokens.includes("light");
    if (hasDark && !hasLight) return "dark";
    if (hasLight && !hasDark) return "light";
    return null; // "normal", "light dark", empty: not decisive
  }

  /**
   * Decides whether a page already renders with a dark theme, so the extension can leave it alone
   * (as Dark Reader's detector, Chromium Auto Dark and Safari Adaptive Dark Mode do).
   * Ladder (first decisive rung wins):
   *   1. site hint selectors (bundled site fixes)
   *   2. theme declared on <html>/<body> via class tokens / data-theme-like attributes / html[dark]
   *   3. strict <meta name="color-scheme" content="dark">
   *   4. computed `color-scheme` on <html> (caller must have disabled the extension's own styles)
   *   5. a 4x4 elementFromPoint grid of effective background luminance (WCAG relative luminance),
   *      weighted with the root/body background
   * Returns { dark: boolean, decided: boolean, reason: string }. `decided` is false when nothing could
   * be measured yet (e.g. no <body> at document_start).
   */
  function detectPageTheme({
    doc,
    win,
    getCS,
    parseColor,
    relativeLuminance,
    hintSelectors = [],
  } = {}) {
    const d = doc || (typeof document !== "undefined" ? document : null);
    if (!d || !d.documentElement) return { dark: false, decided: false, reason: "no-document" };
    const cs = getCS || ((el) => getComputedStyle(el));
    const html = d.documentElement;
    const body = d.body;

    for (const sel of hintSelectors) {
      try {
        if (sel && d.querySelector(sel)) return { dark: true, decided: true, reason: `hint:${sel}` };
      } catch {
        // Invalid hint selector
      }
    }

    const htmlDeclared = readDeclaredTheme(html);
    const bodyDeclared = readDeclaredTheme(body);
    // Let explicit dark on <body> override stale light on <html> (common SSR pattern)
    const declared = bodyDeclared === "dark" ? "dark" : htmlDeclared || bodyDeclared;
    if (declared) return { dark: declared === "dark", decided: true, reason: `declared:${declared}` };

    const meta = d.querySelector('meta[name="color-scheme" i]') || d.querySelector('meta[name="color-scheme"]');
    const metaScheme = meta ? parseColorSchemeValue(meta.getAttribute("content")) : null;
    if (metaScheme === "dark") return { dark: true, decided: true, reason: "meta-color-scheme" };

    let rawRootScheme = "";
    let rootScheme = null;
    try {
      rawRootScheme = String(cs(html).colorScheme || "").toLowerCase();
      rootScheme = parseColorSchemeValue(rawRootScheme);
    } catch {
      rawRootScheme = "";
      rootScheme = null;
    }
    if (rootScheme === "dark") return { dark: true, decided: true, reason: "computed-color-scheme" };

    if (!body || typeof parseColor !== "function" || typeof relativeLuminance !== "function") {
      return { dark: false, decided: false, reason: "no-body" };
    }

    const lumOf = (c) => relativeLuminance(c.r, c.g, c.b);
    const osDark = Boolean(
      win && typeof win.matchMedia === "function" && win.matchMedia("(prefers-color-scheme: dark)").matches
    );
    const uaDarkCanvas = rawRootScheme.split(/[\s,]+/).includes("dark") && osDark;
    const defaultCanvas = uaDarkCanvas ? { r: 18, g: 18, b: 18, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };

    const compositeOverCanvas = (fg, bg) => {
      const a = fg.a ?? 1;
      return {
        r: Math.round(fg.r * a + bg.r * (1 - a)),
        g: Math.round(fg.g * a + bg.g * (1 - a)),
        b: Math.round(fg.b * a + bg.b * (1 - a)),
        a: 1,
      };
    };
    const solidBg = (el) => {
      try {
        const c = parseColor(cs(el).backgroundColor);
        return c && c.a >= 0.75 ? c : null;
      } catch {
        return null;
      }
    };
    const rootBgRaw = solidBg(body) || solidBg(html) || null;
    const canvas = rootBgRaw
      ? (rootBgRaw.a >= 0.99 ? rootBgRaw : compositeOverCanvas(rootBgRaw, defaultCanvas))
      : defaultCanvas;

    const w = (win && win.innerWidth) || html.clientWidth || 0;
    const h = (win && win.innerHeight) || html.clientHeight || 0;
    if (!rootBgRaw && (w <= 0 || h <= 0)) {
      return { dark: false, decided: false, reason: "no-viewport" };
    }

    let darkVotes = 0;
    let lightVotes = 0;
    const vote = (lum, weight) => {
      if (lum < 0.2) darkVotes += weight;
      else if (lum > 0.4) lightVotes += weight;
    };
    vote(lumOf(canvas), 2);

    const deepElementAt = (x, y) => {
      let el = d.elementFromPoint(x, y);
      let depth = 0;
      while (el && el.shadowRoot && typeof el.shadowRoot.elementFromPoint === "function" && depth++ < 6) {
        const inner = el.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === el) break;
        el = inner;
      }
      return el;
    };

    // A page that paints an explicit light root background and only has dark *sections* (a navy hero, a
    // dark banner) is a light page: those sections end well before the document does, with the light root
    // showing below them (MediaFire). Their samples are not counted. A dark app shell that runs to the
    // end of the document (body #fff under a full-height dark #app) still votes normally.
    const lightRoot = Boolean(rootBgRaw && lumOf(canvas) > 0.4);
    const docHeight = Math.max(html.scrollHeight || 0, (body && body.scrollHeight) || 0);
    const scrollY = (win && win.scrollY) || 0;
    const endsAboveDocEnd = (el) => {
      if (!lightRoot || !el || typeof el.getBoundingClientRect !== "function" || docHeight <= h) return false;
      try {
        return el.getBoundingClientRect().bottom + scrollY < docHeight - h * 0.5;
      } catch {
        return false;
      }
    };
    const isFixed = (el) => {
      try {
        return cs(el).position === "fixed";
      } catch {
        return false;
      }
    };

    let samples = 0;
    let skipped = 0;
    if (w > 0 && h > 0 && typeof d.elementFromPoint === "function") {
      for (let i = 0; i < SAMPLE_GRID; i++) {
        for (let j = 0; j < SAMPLE_GRID; j++) {
          let el = null;
          try {
            el = deepElementAt(((i + 0.5) / SAMPLE_GRID) * w, ((j + 0.5) / SAMPLE_GRID) * h);
          } catch {
            el = null;
          }
          if (!el) continue;
          if (el.tagName && MEDIA_TAGS.has(el.tagName.toUpperCase())) el = el.parentElement;
          let bg = null;
          let surface = null;
          let overlay = false;
          for (
            let cur = el, depth = 0;
            cur && cur.nodeType === 1 && depth < 40;
            cur = cur.parentElement || (typeof cur.getRootNode === "function" ? cur.getRootNode().host : null), depth++
          ) {
            if (cur === html || cur === body) break;
            // Cookie bars, chat bubbles and other fixed overlays say nothing about the page's theme
            if (isFixed(cur)) {
              overlay = true;
              break;
            }
            if (!bg) {
              const c = solidBg(cur);
              if (c) {
                bg = c.a >= 0.99 ? c : compositeOverCanvas(c, canvas);
                surface = cur;
              }
            }
          }
          if (overlay || (surface && endsAboveDocEnd(surface))) {
            skipped++;
            continue;
          }
          vote(lumOf(bg || canvas), 1);
          samples++;
        }
      }
    }
    return {
      dark: darkVotes > lightVotes,
      decided: true,
      reason: `sampled:${samples}:skipped=${skipped}:dark=${darkVotes}:light=${lightVotes}`,
    };
  }

  function containsColorEmoji(text) {
    if (typeof text !== "string" || !text) return false;
    EMOJI_RE.lastIndex = 0;
    return EMOJI_RE.test(text);
  }

  function splitEmojiSegments(text) {
    if (typeof text !== "string" || !text) return [];
    EMOJI_RE.lastIndex = 0;
    const segments = [];
    let lastIdx = 0;
    let match;

    while ((match = EMOJI_RE.exec(text)) !== null) {
      if (match.index > lastIdx) {
        segments.push({ text: text.slice(lastIdx, match.index), isEmoji: false });
      }
      segments.push({ text: match[0], isEmoji: true });
      lastIdx = match.index + match[0].length;
    }

    if (lastIdx < text.length) {
      segments.push({ text: text.slice(lastIdx), isEmoji: false });
    }
    return segments;
  }

  function shouldSkipEmojiParent(parentEl, getDisplayFn) {
    if (!parentEl || parentEl.nodeType !== 1) return true;
    if (SKIP_EMOJI_TAGS.has(parentEl.tagName.toUpperCase())) return true;
    if (parentEl.isContentEditable) return true;
    if (typeof parentEl.closest === "function" && parentEl.closest(SKIP_EMOJI_ANCESTOR_SELECTOR)) {
      return true;
    }
    if (typeof getDisplayFn === "function") {
      const display = getDisplayFn(parentEl);
      if (FLEX_OR_GRID_DISPLAYS.has(display)) return true;
    }
    return false;
  }

  function isCompanionTextNode(node) {
    return Boolean(node && companionTextNodes.has(node));
  }

  /**
   * Wraps color emojis inside a Text node in <di-emoji> siblings while keeping the original
   * Text node attached to its parent so frameworks (React/Vue/Svelte) never hit removeChild NotFoundError.
   */
  function wrapEmojisInTextNode(textNode, managedMap, doc) {
    if (!textNode || textNode.nodeType !== 3 || !textNode.parentNode) return false;
    if (managedMap.has(textNode) || companionTextNodes.has(textNode)) return false;

    const raw = textNode.data;
    if (!containsColorEmoji(raw)) return false;

    const segments = splitEmojiSegments(raw);
    if (!segments.length) return false;

    const d = doc || document;
    const frag = d.createDocumentFragment();
    const companions = [];

    let startIdx = 0;
    if (!segments[0].isEmoji) {
      textNode.data = segments[0].text;
      startIdx = 1;
    } else {
      textNode.data = "";
    }

    for (let i = startIdx; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.isEmoji) {
        const el = d.createElement("di-emoji");
        el.setAttribute("data-dark-inverter-emoji", "1");
        el.appendChild(d.createTextNode(seg.text));
        companions.push(el);
        frag.appendChild(el);
      } else {
        const tn = d.createTextNode(seg.text);
        companionTextNodes.add(tn);
        companions.push(tn);
        frag.appendChild(tn);
      }
    }

    textNode.parentNode.insertBefore(frag, textNode.nextSibling);
    managedMap.set(textNode, companions);
    return true;
  }

  function cleanupOrphanedCompanions(textNode, managedMap) {
    const companions = managedMap.get(textNode);
    if (!companions) return false;
    for (const node of companions) {
      if (node.parentNode) node.remove();
    }
    managedMap.delete(textNode);
    return true;
  }

  function handleManagedTextMutation(textNode, managedMap, doc) {
    if (!managedMap.has(textNode)) return false;
    cleanupOrphanedCompanions(textNode, managedMap);
    if (textNode.parentNode && containsColorEmoji(textNode.data)) {
      return wrapEmojisInTextNode(textNode, managedMap, doc);
    }
    return false;
  }

  function restoreAllManagedTextNodes(managedMap) {
    for (const [textNode, companions] of Array.from(managedMap.entries())) {
      let fullText = textNode.data;
      for (const node of companions) {
        fullText += node.textContent;
        if (node.parentNode) node.remove();
      }
      if (textNode.parentNode) {
        textNode.data = fullText;
      }
      managedMap.delete(textNode);
    }
  }

  function hasRealBackgroundUrl(bgValue) {
    return (
      typeof bgValue === "string" &&
      bgValue !== "none" &&
      /url\(\s*(?:"[^"\s][^"]*"|'[^'\s][^']*'|[^'"\s)][^)]*)\s*\)/i.test(bgValue)
    );
  }

  function shouldMarkBackgroundElement(el, bgValue) {
    if (!el || el.nodeType !== 1) return false;
    if (!hasRealBackgroundUrl(bgValue)) return false;
    if (BG_EXCLUDED_TAGS.has(el.tagName.toUpperCase())) return false;
    if (
      el.parentElement &&
      typeof el.parentElement.closest === "function" &&
      el.parentElement.closest(COUNTER_INVERTED_ANCESTOR_SELECTOR)
    ) {
      return false;
    }
    if (typeof el.querySelector === "function" && el.querySelector(EMBEDDED_MEDIA_SELECTOR)) {
      return false;
    }
    return true;
  }

  function buildShadowStyleCSS() {
    const media = `img, video, iframe, canvas, embed, object, svg image, g-emoji, di-emoji, [data-dark-inverter-bg], ${VIDEO_PLAYER_SELECTOR}`;
    const ancestors = `img, video, iframe, canvas, embed, object, g-emoji, [data-dark-inverter-bg], ${VIDEO_PLAYER_SELECTOR}`;
    // Keep base rule at specificity (0,2,0) (no `html` tag) so later (0,2,0) :host(:fullscreen) & override resets win
    return [
      `:host-context([data-dark-inverter="on"]) :where(${media}) {`,
      "  filter: invert(100%) hue-rotate(180deg) !important;",
      "}",
      ':host-context([data-dark-inverter="on"]) di-emoji {',
      "  display: inline-block;",
      "}",
      ':host-context([data-dark-inverter="on"]) iframe {',
      "  color-scheme: normal !important;",
      "}",
      // Top-layer modal dialogs / popovers inside shadow roots escape the root filter (see dark-mode.css)
      ':host-context([data-dark-inverter="on"]) :where(dialog:modal, :popover-open):not(:where(img, video, iframe, canvas, embed, object, [data-dark-inverter-bg], [data-dark-inverter-override="none"])) {',
      "  filter: invert(100%) hue-rotate(180deg) !important;",
      "}",
      `:host-context([data-dark-inverter="on"]) :where(${ancestors}):not([data-dark-inverter-override="none"]) :where(${media}) {`,
      "  filter: none !important;",
      "}",
      // Cancel shadow counter-inversion when the shadow host or a light-DOM ancestor is already counter-inverted
      `:host([data-dark-inverter-override="invert"]) :where(${media}),`,
      `:host([data-dark-inverter-bg]:not([data-dark-inverter-override="none"])) :where(${media}),`,
      `:host-context([data-dark-inverter-override="invert"]) :where(${media}),`,
      `:host-context([data-dark-inverter-bg]:not([data-dark-inverter-override="none"])) :where(${media}) {`,
      "  filter: none !important;",
      "}",
      // Reset filters whenever an element inside shadow DOM, the shadow host, or a light-DOM player wrapper enters top-layer fullscreen
      ":host(:fullscreen),",
      ":host(:-webkit-full-screen),",
      `:host(:fullscreen) :where(${media}, dialog:modal, :popover-open),`,
      `:host(:-webkit-full-screen) :where(${media}, dialog:modal, :popover-open),`,
      `:host-context(:fullscreen) :where(${media}, dialog:modal, :popover-open),`,
      `:host-context(:-webkit-full-screen) :where(${media}, dialog:modal, :popover-open),`,
      ':host-context([data-dark-inverter="on"]) :fullscreen,',
      ':host-context([data-dark-inverter="on"]) :-webkit-full-screen,',
      `:host-context([data-dark-inverter="on"]) :fullscreen :where(${media}, dialog:modal, :popover-open),`,
      `:host-context([data-dark-inverter="on"]) :-webkit-full-screen :where(${media}, dialog:modal, :popover-open) {`,
      "  filter: none !important;",
      "}",
    ].join("\n");
  }

  return {
    COUNTER_INVERTED_TAGS,
    VIDEO_PLAYER_SELECTOR,
    COUNTER_INVERTED_ANCESTOR_SELECTOR,
    SKIP_EMOJI_ANCESTOR_SELECTOR,
    FALLBACK_EMOJI_RE,
    detectPageTheme,
    readDeclaredTheme,
    containsColorEmoji,
    splitEmojiSegments,
    shouldSkipEmojiParent,
    isCompanionTextNode,
    wrapEmojisInTextNode,
    cleanupOrphanedCompanions,
    handleManagedTextMutation,
    restoreAllManagedTextNodes,
    hasRealBackgroundUrl,
    shouldMarkBackgroundElement,
    buildShadowStyleCSS,
  };
});
