// icon-classifier.js — Smart icon inversion for Dynamic mode. Small bitmap/SVG images (UI icons, sprite
// sheets, thin separators) drawn in a dark tone vanish on the dark canvas because CSS color rewriting
// cannot recolor pixels. This samples each small image once (decoded locally, never shown to the page)
// and marks the ones that are monochrome in the "wrong" tone with data-dark-inverter-img="invert".
// Photos, avatars, colorful brand logos and light-on-transparent logos are left alone.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.DarkInverterIcons = api;
})(typeof globalThis !== "undefined" ? globalThis : self, function () {
  "use strict";

  const ICON_ATTR = "data-dark-inverter-img";
  const ICON_RULE = `[${ICON_ATTR}="invert"] { filter: invert(100%) hue-rotate(180deg) !important; }`;
  const MAX_ICON_PX = 64; // both sides at or below: icon
  const THIN_SIDE_PX = 8; // or one side at or below (separators, underlines) ...
  const MAX_THIN_LONG_PX = 2000; // ... up to this length
  const SAMPLE_SIDE = 32; // decode at most 32x32 (~1000 pixels)
  const MAX_CANDIDATES = 2000; // pages with more candidates are skipped entirely
  const MAX_CONCURRENT = 4;
  const MAX_VERDICTS = 600;
  const URL_DENYLIST = /avatar|photo|flag|emoji/i;
  const CANDIDATE_SELECTOR =
    'img, [class*="icon" i], [class*="logo" i], [class*="sprite" i], [style*="url("]';

  function srgbToLinear(c) {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function luminance(r, g, b) {
    return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  }

  /**
   * Classifies RGBA pixels (Uint8ClampedArray / array, length width*height*4) for a target theme.
   * Returns "invert" only for mostly-monochrome images whose visible pixels share the tone that
   * disappears on the new canvas (dark pixels on a dark target), with transparency around them.
   */
  function classifyPixels(data, width, height, theme) {
    const total = width * height;
    if (!data || !total || data.length < total * 4) return "keep";
    let transparent = 0;
    let opaque = 0;
    let dark = 0;
    let light = 0;
    let colorful = 0;
    const palette = new Set();
    for (let i = 0; i < total * 4; i += 4) {
      const a = data[i + 3];
      if (a < 26) {
        transparent++;
        continue;
      }
      opaque++;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const l = luminance(r, g, b);
      if (l < 0.18) dark++;
      else if (l > 0.6) light++;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max > 60 && (max - min) / max > 0.35) colorful++;
      palette.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
    }
    if (opaque < total * 0.02) return "keep"; // blank / spacer
    const colorRatio = colorful / opaque;
    if (colorRatio > 0.15) return "keep"; // brand colors
    if (palette.size > 48 && colorRatio > 0.05) return "keep"; // photo-like
    const wrongTone = (theme === "light" ? light : dark) / opaque;
    if (wrongTone >= 0.7 && transparent / total >= 0.1) return "invert";
    return "keep";
  }

  const SVG_COLOR_RE =
    /(?:fill|stroke|stop-color|flood-color|color)\s*[:=]\s*["']?\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-zA-Z]+)/g;

  /**
   * Classifies SVG source text (an <img src="*.svg"> icon). Inside an <img>, unset fills and
   * currentColor render black. Gradients or embedded rasters mean artwork: keep.
   */
  function classifySvgText(text, theme, parseColor) {
    if (typeof text !== "string" || !text || typeof parseColor !== "function") return "keep";
    if (/<(?:image|foreignObject|linearGradient|radialGradient|pattern)\b/i.test(text)) return "keep";
    let counted = 0;
    let dark = 0;
    let light = 0;
    let colorful = 0;
    SVG_COLOR_RE.lastIndex = 0;
    let m;
    let guard = 0;
    while ((m = SVG_COLOR_RE.exec(text)) && guard++ < 400) {
      const raw = m[1].toLowerCase();
      if (raw === "none" || raw === "transparent" || raw === "inherit" || raw === "url") continue;
      const c = raw === "currentcolor" ? { r: 0, g: 0, b: 0, a: 1 } : parseColor(raw);
      if (!c || (c.a !== undefined && c.a < 0.1)) continue;
      counted++;
      const l = luminance(c.r, c.g, c.b);
      if (l < 0.18) dark++;
      else if (l > 0.6) light++;
      const max = Math.max(c.r, c.g, c.b);
      const min = Math.min(c.r, c.g, c.b);
      if (max > 60 && (max - min) / max > 0.35) colorful++;
    }
    if (counted === 0) return theme === "dark" ? "invert" : "keep"; // default black fill
    if (colorful / counted > 0.2) return "keep";
    const wrongTone = (theme === "light" ? light : dark) / counted;
    return wrongTone >= 0.8 ? "invert" : "keep";
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function utf8ToBase64(str) {
    if (typeof TextEncoder === "function") {
      const bytes = new TextEncoder().encode(str);
      let bin = "";
      const CHUNK = 0x8000;
      for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
      }
      return btoa(bin);
    }
    return btoa(unescape(encodeURIComponent(str)));
  }

  /** Parses a data:image/... URL into { ok, type, data(base64) } without any network or DOM use. */
  function readDataUrl(url) {
    const comma = url.indexOf(",");
    if (comma === -1) return { ok: false };
    const meta = url.slice(5, comma).toLowerCase();
    const type = meta.split(";")[0];
    if (!type.startsWith("image/")) return { ok: false };
    const payload = url.slice(comma + 1);
    if (payload.length > 700000) return { ok: false };
    try {
      const data = meta.includes(";base64")
        ? (payload.includes("%") ? decodeURIComponent(payload) : payload).replace(/\s+/g, "")
        : utf8ToBase64(decodeURIComponent(payload));
      return { ok: true, type, data };
    } catch {
      return { ok: false };
    }
  }

  /** Default decoder: createImageBitmap + OffscreenCanvas, downscaled to SAMPLE_SIDE. */
  async function decodeRaster(bytes, type) {
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return null;
    const bmp = await createImageBitmap(new Blob([bytes], { type }));
    try {
      const scale = Math.min(1, SAMPLE_SIDE / Math.max(bmp.width, bmp.height, 1));
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(bmp, 0, 0, w, h);
      return { data: ctx.getImageData(0, 0, w, h).data, width: w, height: h };
    } finally {
      if (typeof bmp.close === "function") bmp.close();
    }
  }

  const SINGLE_BG_URL_RE = /^url\(\s*(?:"([^"]+)"|'([^']+)'|([^)"'\s]+))\s*\)$/i;

  function singleBackgroundUrl(bg) {
    if (!bg || bg === "none") return null;
    const match = bg.trim().match(SINGLE_BG_URL_RE);
    if (!match) return null;
    return match[1] || match[2] || match[3] || null;
  }

  /**
   * doc, getCS(el), parseColor(str): page access. fetchImage(url) -> Promise<{ok, type, data(base64)}>
   * (cross-origin bytes come from the background proxy). isProtected(el): engine exclusions.
   * decode(bytes, type) -> Promise<{data,width,height}|null> (injectable for tests).
   */
  function createIconClassifier({ doc, getCS, parseColor, fetchImage, isProtected, decode = decodeRaster, schedule } = {}) {
    const d = doc;
    const verdicts = new Map(); // `${theme}|${url}` -> "invert" | "keep" | Promise
    const marked = new Set();
    const markedUrl = new WeakMap(); // Element -> url its verdict was based on
    const injected = new Set();
    let ruleRoots = new WeakSet();
    let enabled = false;
    let theme = "dark";
    let generation = 0;
    let queue = [];
    let running = 0;
    const runLater =
      schedule ||
      ((fn) => {
        if (typeof requestIdleCallback === "function") requestIdleCallback(fn, { timeout: 2000 });
        else setTimeout(fn, 50);
      });

    function unmark(el) {
      el.removeAttribute(ICON_ATTR);
      marked.delete(el);
      markedUrl.delete(el);
    }

    function clear() {
      generation++;
      for (const el of marked) {
        el.removeAttribute(ICON_ATTR);
        markedUrl.delete(el);
      }
      marked.clear();
      for (const st of injected) st.remove();
      injected.clear();
      ruleRoots = new WeakSet();
      queue = [];
    }

    /** Updates on/off and the target theme; any change drops all marks (verdicts depend on theme). */
    function setState({ enabled: on, theme: t } = {}) {
      const nextEnabled = Boolean(on) && (t === "dark" || t === "light");
      const nextTheme = t === "light" ? "light" : "dark";
      if (nextEnabled !== enabled || nextTheme !== theme) {
        clear();
        enabled = nextEnabled;
        theme = nextTheme;
      }
    }

    function ensureRule(el) {
      let rootNode = null;
      try {
        rootNode = typeof el.getRootNode === "function" ? el.getRootNode() : d;
      } catch {
        rootNode = d;
      }
      if (!rootNode || ruleRoots.has(rootNode)) return;
      const container = rootNode.nodeType === 11 ? rootNode : d.head || d.documentElement;
      if (!container) return;
      const st = d.createElement("style");
      st.setAttribute("data-dark-inverter-dynamic", "icons");
      st.textContent = ICON_RULE;
      container.appendChild(st);
      injected.add(st);
      ruleRoots.add(rootNode);
    }

    function apply(el, url) {
      if (!enabled || el.isConnected === false) return;
      if (isProtected && isProtected(el)) return;
      el.setAttribute(ICON_ATTR, "invert");
      marked.add(el);
      markedUrl.set(el, url);
      ensureRule(el);
    }

    function resolveUrl(raw) {
      if (!raw) return null;
      if (raw.startsWith("data:")) return raw.startsWith("data:image/") ? raw : null;
      try {
        const u = new URL(raw, d.baseURI || (d.location && d.location.href) || undefined);
        return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
      } catch {
        return null;
      }
    }

    function surfaceMatchesTheme(el, targetTheme) {
      if (typeof parseColor !== "function") return true;
      let cur = el;
      let depth = 0;
      while (cur && cur.nodeType === 1 && depth++ < 32) {
        let bgStr = "";
        try {
          bgStr = getCS(cur)?.backgroundColor || "";
        } catch {
          bgStr = "";
        }
        const c = parseColor(bgStr);
        if (c && c.a >= 0.5) {
          const lum = luminance(c.r, c.g, c.b);
          return targetTheme === "light" ? lum > 0.45 : lum < 0.35;
        }
        cur =
          cur.parentElement ||
          (typeof cur.getRootNode === "function" ? cur.getRootNode().host || null : null);
      }
      // All ancestors transparent -> sits on the themed canvas, which matches targetTheme
      return true;
    }

    function pruneDisconnected() {
      for (const el of Array.from(marked)) {
        if (el && el.isConnected === false) {
          marked.delete(el);
          markedUrl.delete(el);
        }
      }
      for (const st of Array.from(injected)) {
        if (st && st.isConnected === false) injected.delete(st);
      }
    }

    function collect(root) {
      pruneDisconnected();
      const els = [];
      if (root.nodeType === 1 && typeof root.matches === "function") {
        try {
          if (root.matches(CANDIDATE_SELECTOR)) els.push(root);
        } catch {
          // Ignore
        }
      }
      if (typeof root.querySelectorAll === "function") {
        for (const el of root.querySelectorAll(CANDIDATE_SELECTOR)) els.push(el);
      }
      if (els.length > MAX_CANDIDATES) return [];
      const out = [];
      for (const el of els) {
        if (isProtected && isProtected(el)) {
          if (markedUrl.has(el)) unmark(el);
          continue;
        }
        let cs;
        let rect;
        try {
          cs = getCS(el);
          rect = el.getBoundingClientRect();
        } catch {
          continue;
        }
        if (!cs || cs.display === "none" || !rect) {
          if (markedUrl.has(el)) unmark(el);
          continue;
        }
        const w = rect.width;
        const h = rect.height;
        if (!(w > 0 && h > 0)) {
          if (markedUrl.has(el)) unmark(el);
          continue;
        }
        const small = (w <= MAX_ICON_PX && h <= MAX_ICON_PX) ||
          (Math.min(w, h) <= THIN_SIDE_PX && Math.max(w, h) <= MAX_THIN_LONG_PX);
        if (!small) {
          if (markedUrl.has(el)) unmark(el);
          continue;
        }
        // A filter inverts everything inside the box: background-image icons must be empty boxes
        if (el.tagName !== "IMG" && ((el.childElementCount || 0) > 0 || (el.textContent || "").trim())) {
          if (markedUrl.has(el)) unmark(el);
          continue;
        }
        if (!surfaceMatchesTheme(el, theme)) {
          if (markedUrl.has(el)) unmark(el);
          continue;
        }
        const raw = el.tagName === "IMG" ? el.currentSrc || el.getAttribute("src") : singleBackgroundUrl(cs.backgroundImage);
        const url = resolveUrl(raw);
        const prevUrl = markedUrl.get(el);
        if (prevUrl !== undefined && prevUrl !== url) unmark(el); // image swapped (lazy loading, state)
        if (!url || prevUrl === url) continue;
        if (URL_DENYLIST.test(url.startsWith("data:") ? "" : url)) continue;
        out.push({ el, url });
      }
      return out;
    }

    async function classifyUrl(url, t) {
      const res = url.startsWith("data:") ? readDataUrl(url) : await fetchImage(url);
      if (!res || !res.ok || typeof res.data !== "string" || typeof res.type !== "string") return "keep";
      const bytes = base64ToBytes(res.data);
      if (res.type === "image/svg+xml") {
        const text = typeof TextDecoder === "function" ? new TextDecoder("utf-8").decode(bytes) : "";
        return classifySvgText(text, t, parseColor);
      }
      const px = await decode(bytes, res.type);
      return px ? classifyPixels(px.data, px.width, px.height, t) : "keep";
    }

    function pump() {
      while (running < MAX_CONCURRENT && queue.length > 0) {
        const job = queue.shift();
        if (job.gen !== generation) continue;
        const known = verdicts.get(job.key);
        if (known === "invert") {
          apply(job.el, job.url);
          continue;
        }
        if (known === "keep") continue;
        if (known && typeof known.then === "function") {
          known.then((v) => {
            if (job.gen === generation && v === "invert") apply(job.el, job.url);
          });
          continue;
        }
        running++;
        const promise = classifyUrl(job.url, theme).catch(() => "keep");
        if (verdicts.size >= MAX_VERDICTS) verdicts.delete(verdicts.keys().next().value);
        verdicts.set(job.key, promise);
        promise.then((v) => {
          verdicts.set(job.key, v);
          running--;
          if (job.gen === generation && v === "invert") apply(job.el, job.url);
          pump();
        });
      }
    }

    /** Queues small images under root for classification (in an idle callback). */
    function scan(root) {
      if (!enabled || !root) return;
      const gen = generation;
      runLater(() => {
        if (!enabled || gen !== generation) return;
        for (const { el, url } of collect(root)) {
          queue.push({ el, url, key: `${theme}|${url}`, gen });
        }
        pump();
      });
    }

    /** Resolves once every queued/in-flight classification has settled (tests). */
    async function idle() {
      while (running > 0 || queue.length > 0) {
        await Promise.all(Array.from(verdicts.values()).filter((v) => v && typeof v.then === "function"));
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    return { setState, scan, clear, idle, getMarkedCount: () => marked.size };
  }

  return {
    ICON_ATTR,
    classifyPixels,
    classifySvgText,
    readDataUrl,
    singleBackgroundUrl,
    createIconClassifier,
  };
});
