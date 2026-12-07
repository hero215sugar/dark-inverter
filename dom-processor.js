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

  function parseCssColor(colorStr) {
    if (typeof colorStr !== "string") return null;
    const m = colorStr
      .trim()
      .match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i);
    if (!m) return null;
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    const a = m[4] === undefined ? 1 : Number(m[4]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return { r, g, b, a, lum };
  }

  /**
   * Determines whether the page's pre-filter source theme is natively dark (e.g. YouTube Dark Mode,
   * dark wikis with semi-transparent overlays) so dark-mode.css uses matching backdrop/base colors.
   */
  function detectDarkSourceTheme({ bodyBg = "", textColors = [] } = {}) {
    let sawLightText = false;
    let sawDarkText = false;
    for (const c of textColors) {
      const parsed = parseCssColor(c);
      if (!parsed || parsed.a < 0.5) continue;
      if (parsed.lum > 0.55) sawLightText = true;
      else if (parsed.lum < 0.4) sawDarkText = true;
    }

    if (sawLightText) return true;

    const bg = parseCssColor(bodyBg);
    if (bg && bg.a >= 0.5 && bg.lum < 0.4 && !sawDarkText) {
      return true;
    }
    return false;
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
    if (SKIP_EMOJI_TAGS.has(parentEl.tagName)) return true;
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
    if (BG_EXCLUDED_TAGS.has(el.tagName)) return false;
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
      `:host-context([data-dark-inverter="on"]) :where(${ancestors}) :where(${media}) {`,
      "  filter: none !important;",
      "}",
      // Cancel shadow counter-inversion when the shadow host or a light-DOM ancestor is already counter-inverted
      `:host([data-dark-inverter-override="invert"]) :where(${media}),`,
      `:host([data-dark-inverter-bg]) :where(${media}),`,
      `:host-context([data-dark-inverter-override="invert"]) :where(${media}),`,
      `:host-context([data-dark-inverter-bg]) :where(${media}) {`,
      "  filter: none !important;",
      "}",
      // Reset filters whenever an element inside shadow DOM, the shadow host, or a light-DOM player wrapper enters top-layer fullscreen
      ":host(:fullscreen),",
      ":host(:-webkit-full-screen),",
      `:host(:fullscreen) :where(${media}),`,
      `:host(:-webkit-full-screen) :where(${media}),`,
      `:host-context(:fullscreen) :where(${media}),`,
      `:host-context(:-webkit-full-screen) :where(${media}),`,
      ':host-context([data-dark-inverter="on"]) :fullscreen,',
      ':host-context([data-dark-inverter="on"]) :-webkit-full-screen,',
      `:host-context([data-dark-inverter="on"]) :fullscreen :where(${media}),`,
      `:host-context([data-dark-inverter="on"]) :-webkit-full-screen :where(${media}) {`,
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
    parseCssColor,
    detectDarkSourceTheme,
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
