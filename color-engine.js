// color-engine.js — Zero-dependency HSL/WCAG semantic color remapper and CSS color-only rewriter (supports CSS Nesting).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.DarkInverterColor = api;
})(typeof globalThis !== "undefined" ? globalThis : self, function () {
  "use strict";

  const NAMED_COLORS = Object.freeze(Object.assign(Object.create(null), {
    aliceblue: [240, 248, 255], antiquewhite: [250, 235, 215], aqua: [0, 255, 255],
    aquamarine: [127, 255, 212], azure: [240, 255, 255], beige: [245, 245, 220],
    bisque: [255, 228, 196], black: [0, 0, 0], blanchedalmond: [255, 235, 205],
    blue: [0, 0, 255], blueviolet: [138, 43, 226], brown: [165, 42, 42],
    burlywood: [222, 184, 135], cadetblue: [95, 158, 160], chartreuse: [127, 255, 0],
    chocolate: [210, 105, 30], coral: [255, 127, 80], cornflowerblue: [100, 149, 237],
    cornsilk: [255, 248, 220], crimson: [220, 20, 60], cyan: [0, 255, 255],
    darkblue: [0, 0, 139], darkcyan: [0, 139, 139], darkgoldenrod: [184, 134, 11],
    darkgray: [169, 169, 169], darkgreen: [0, 100, 0], darkgrey: [169, 169, 169],
    darkkhaki: [189, 183, 107], darkmagenta: [139, 0, 139], darkolivegreen: [85, 107, 47],
    darkorange: [255, 140, 0], darkorchid: [153, 50, 204], darkred: [139, 0, 0],
    darksalmon: [233, 150, 122], darkseagreen: [143, 188, 143], darkslateblue: [72, 61, 139],
    darkslategray: [47, 79, 79], darkslategrey: [47, 79, 79], darkturquoise: [0, 206, 209],
    darkviolet: [148, 0, 211], deeppink: [255, 20, 147], deepskyblue: [0, 191, 255],
    dimgray: [105, 105, 105], dimgrey: [105, 105, 105], dodgerblue: [30, 144, 255],
    firebrick: [178, 34, 34], floralwhite: [255, 250, 240], forestgreen: [34, 139, 34],
    fuchsia: [255, 0, 255], gainsboro: [220, 220, 220], ghostwhite: [248, 248, 255],
    gold: [255, 215, 0], goldenrod: [218, 165, 32], gray: [128, 128, 128],
    green: [0, 128, 0], greenyellow: [173, 255, 47], grey: [128, 128, 128],
    honeydew: [240, 255, 240], hotpink: [255, 105, 180], indianred: [205, 92, 92],
    indigo: [75, 0, 130], ivory: [255, 255, 240], khaki: [240, 230, 140],
    lavender: [230, 230, 250], lavenderblush: [255, 240, 245], lawngreen: [124, 252, 0],
    lemonchiffon: [255, 250, 205], lightblue: [173, 216, 230], lightcoral: [240, 128, 128],
    lightcyan: [224, 255, 255], lightgoldenrodyellow: [250, 250, 210], lightgray: [211, 211, 211],
    lightgreen: [144, 238, 144], lightgrey: [211, 211, 211], lightpink: [255, 182, 193],
    lightsalmon: [255, 160, 122], lightseagreen: [32, 178, 170], lightskyblue: [135, 206, 250],
    lightslategray: [119, 136, 153], lightslategrey: [119, 136, 153], lightsteelblue: [176, 196, 222],
    lightyellow: [255, 255, 224], lime: [0, 255, 0], limegreen: [50, 205, 50],
    linen: [250, 240, 230], magenta: [255, 0, 255], maroon: [128, 0, 0],
    mediumaquamarine: [102, 205, 170], mediumblue: [0, 0, 205], mediumorchid: [186, 85, 211],
    mediumpurple: [147, 112, 219], mediumseagreen: [60, 179, 113], mediumslateblue: [123, 104, 238],
    mediumspringgreen: [0, 250, 154], mediumturquoise: [72, 209, 204], mediumvioletred: [199, 21, 133],
    midnightblue: [25, 25, 112], mintcream: [245, 255, 250], mistyrose: [255, 228, 225],
    moccasin: [255, 228, 181], navajowhite: [255, 222, 173], navy: [0, 0, 128],
    oldlace: [253, 245, 230], olive: [128, 128, 0], olivedrab: [107, 142, 35],
    orange: [255, 165, 0], orangered: [255, 69, 0], orchid: [218, 112, 214],
    palegoldenrod: [238, 232, 170], palegreen: [152, 251, 152], paleturquoise: [175, 238, 238],
    palevioletred: [219, 112, 147], papayawhip: [255, 239, 213], peachpuff: [255, 218, 185],
    peru: [205, 133, 63], pink: [255, 192, 203], plum: [221, 160, 221],
    powderblue: [176, 224, 230], purple: [128, 0, 128], rebeccapurple: [102, 51, 153],
    red: [255, 0, 0], rosybrown: [188, 143, 143], royalblue: [65, 105, 225],
    saddlebrown: [139, 69, 19], salmon: [250, 128, 114], sandybrown: [244, 164, 96],
    seagreen: [46, 139, 87], seashell: [255, 245, 238], sienna: [160, 82, 45],
    silver: [192, 192, 192], skyblue: [135, 206, 235], slateblue: [106, 90, 205],
    slategray: [112, 128, 144], slategrey: [112, 128, 144], snow: [255, 250, 250],
    springgreen: [0, 255, 127], steelblue: [70, 130, 180], tan: [210, 180, 140],
    teal: [0, 128, 128], thistle: [216, 191, 216], tomato: [255, 99, 71],
    turquoise: [64, 224, 208], violet: [238, 130, 238], wheat: [245, 222, 179],
    white: [255, 255, 255], whitesmoke: [245, 245, 245], yellow: [255, 255, 0],
    yellowgreen: [154, 205, 50],
  }));

  const COLOR_PROP_ROLES = new Map([
    ["background-color", "bg"],
    ["background", "bg"],
    ["background-image", "bg"],
    ["color", "text"],
    ["-webkit-text-fill-color", "text"],
    ["caret-color", "text"],
    ["text-decoration-color", "text"],
    ["column-rule-color", "border"],
    ["fill", "text"],
    ["stroke", "border"],
    ["stop-color", "bg"],
    ["flood-color", "bg"],
    ["border", "border"],
    ["border-color", "border"],
    ["border-top", "border"],
    ["border-right", "border"],
    ["border-bottom", "border"],
    ["border-left", "border"],
    ["border-top-color", "border"],
    ["border-right-color", "border"],
    ["border-bottom-color", "border"],
    ["border-left-color", "border"],
    ["border-block", "border"],
    ["border-inline", "border"],
    ["border-block-color", "border"],
    ["border-inline-color", "border"],
    ["outline", "ring"],
    ["outline-color", "ring"],
    ["box-shadow", "shadow"],
    ["text-shadow", "shadow"],
    ["scrollbar-color", "border"],
  ]);

  const VIDEO_PLAYER_SELECTOR_RE =
    /(?:\.html5-video-player|\.ytp-|\.video-js|\.vjs-|\.plyr|\.jwplayer|\.jw-|\.shaka-|\.flowplayer|\.dplayer|\.artplayer|\.bpx-player|\.vds-)/i;

  const SKIP_AT_RULES_RE =
    /^@(?:font-face|keyframes|-webkit-keyframes|charset|import|namespace|page|property|counter-style)\b/i;

  const MAX_PRELUDE_LENGTH = 2048;
  const DARK_CANVAS_RGB = { r: 19, g: 19, b: 19, a: 1 };
  const LIGHT_CANVAS_RGB = { r: 250, g: 250, b: 250, a: 1 };

  // WCAG 2.2 contrast levels. SC 1.4.3 (AA) / 1.4.6 (AAA); "large" = >= 24px, or >= 18.66px at weight >= 700.
  const CONTRAST_LEVELS = Object.freeze({
    AA: Object.freeze({ normal: 4.5, large: 3 }),
    AAA: Object.freeze({ normal: 7, large: 4.5 }),
  });
  // Stylesheet remapping cannot see font size, so it aims at the level's normal-text ratio (AA keeps the
  // historical 5.0 safety margin). The per-element guard refines this with real font metrics.
  const DEFAULT_TEXT_CONTRAST = 5.0;
  const RING_CONTRAST = 3.0;
  // Max alpha for a black background treated as a subtle tint (swapped to white in dark mode) rather than a scrim
  const TINT_MAX_ALPHA = 0.25;
  // Light target: a dark translucent overlay stays dark only when it is a modal scrim. Scrims are authored in
  // pure black (Material, MUI, Tailwind black/50) or, at moderate alpha, a tinted near-black. A near-black tinted
  // with the theme's surface color above that alpha is a frosted surface (YouTube's rgba(15,15,15,0.8) top bar, #22).
  const SCRIM_PURE_BLACK_MAX = 8;
  const SCRIM_TINTED_MAX_ALPHA = 0.6;
  // Light target: dark text lands near #171717 (see the text role), so vivid accent backgrounds are lifted until
  // that text reads on them at AA instead of being folded into a pastel.
  const LIGHT_TARGET_TEXT_RGB = { r: 23, g: 23, b: 23, a: 1 };
  const ACCENT_TEXT_CONTRAST = 4.5;
  const ACCENT_MIN_CHROMA = 96;
  // SVG paint properties: saturated colors in them are brand, status or artwork colors (see isSaturatedColor)
  const SVG_PAINT_PROPS = new Set(["fill", "stroke", "stop-color", "flood-color"]);

  const MIN_CUSTOM_CONTRAST = 3.0;
  const MAX_CUSTOM_CONTRAST = 18.0; // ~pure white (or black) text on the engine's canvas

  function normalizeContrastLevel(level) {
    if (level === "AA" || level === "AAA" || level === "off") return level;
    if (typeof level === "number" && Number.isFinite(level)) {
      if (level <= 0) return "off";
      return Math.round(clamp(level, MIN_CUSTOM_CONTRAST, MAX_CUSTOM_CONTRAST) * 10) / 10;
    }
    return "AAA";
  }

  function contrastLevelToRatio(level) {
    const norm = normalizeContrastLevel(level);
    if (norm === "off") return 0;
    if (norm === "AA") return CONTRAST_LEVELS.AA.normal;
    if (norm === "AAA") return CONTRAST_LEVELS.AAA.normal;
    return norm;
  }

  function isLargeText(fontSizePx, fontWeight) {
    const size = Number(fontSizePx) || 0;
    const weight = Number(fontWeight) || 400;
    return size >= 24 || (size >= 18.66 && weight >= 700);
  }

  /** Minimum contrast ratio for text of the given size/weight at a level ("off" -> 0, or numeric ratio 3..12). */
  function contrastTargetFor(level, fontSizePx, fontWeight) {
    const norm = normalizeContrastLevel(level);
    if (norm === "off") return 0;
    const large = isLargeText(fontSizePx, fontWeight);
    const spec = CONTRAST_LEVELS[norm];
    if (spec) return large ? spec.large : spec.normal;
    return large ? Math.max(3, Math.round(norm * 0.65 * 100) / 100) : norm;
  }

  /** Text target used when rewriting stylesheets (no font metrics available). */
  function stylesheetTextContrast(level) {
    const norm = normalizeContrastLevel(level);
    if (norm === "AAA") return CONTRAST_LEVELS.AAA.normal;
    if (typeof norm === "number") return norm;
    return DEFAULT_TEXT_CONTRAST;
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function parseAlpha(str) {
    if (str === undefined || str === "") return 1;
    const trimmed = str.trim().toLowerCase();
    if (trimmed === "none") return 0;
    if (trimmed.endsWith("%")) {
      const n = parseFloat(trimmed);
      return Number.isFinite(n) ? clamp(n / 100, 0, 1) : 1;
    }
    const n = parseFloat(trimmed);
    return Number.isFinite(n) ? clamp(n, 0, 1) : 1;
  }

  function parseChannel255(str) {
    const trimmed = str.trim().toLowerCase();
    if (trimmed === "none") return 0;
    if (trimmed.endsWith("%")) {
      const n = parseFloat(trimmed);
      return Number.isFinite(n) ? clamp(Math.round((n / 100) * 255), 0, 255) : NaN;
    }
    const n = parseFloat(trimmed);
    return Number.isFinite(n) ? clamp(Math.round(n), 0, 255) : NaN;
  }

  function parseHueDeg(str) {
    const trimmed = str.trim().toLowerCase();
    if (trimmed === "none") return 0;
    const n = parseFloat(trimmed);
    if (!Number.isFinite(n)) return NaN;
    let deg = n;
    if (trimmed.endsWith("grad")) deg = n * 0.9;
    else if (trimmed.endsWith("rad")) deg = (n * 180) / Math.PI;
    else if (trimmed.endsWith("turn")) deg = n * 360;
    return ((deg % 360) + 360) % 360;
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;

    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
      else if (max === gn) h = ((bn - rn) / d + 2) * 60;
      else h = ((rn - gn) / d + 4) * 60;
    }
    return { h, s, l };
  }

  function hslToRgb(h, s, l) {
    const hn = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;

    if (hn < 60) [r, g, b] = [c, x, 0];
    else if (hn < 120) [r, g, b] = [x, c, 0];
    else if (hn < 180) [r, g, b] = [0, c, x];
    else if (hn < 240) [r, g, b] = [0, x, c];
    else if (hn < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];

    return {
      r: clamp(Math.round((r + m) * 255), 0, 255),
      g: clamp(Math.round((g + m) * 255), 0, 255),
      b: clamp(Math.round((b + m) * 255), 0, 255),
    };
  }

  // Björn Ottosson's OKLab -> linear sRGB matrices, then sRGB transfer function; out-of-gamut values clamp.
  function oklabToSrgb(L, A, B) {
    const l_ = L + 0.3963377774 * A + 0.2158037573 * B;
    const m_ = L - 0.1055613458 * A - 0.0638541728 * B;
    const s_ = L - 0.0894841775 * A - 1.291485548 * B;
    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const sc = s_ * s_ * s_;
    const lin = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * sc,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * sc,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * sc,
    ];
    const enc = (c) => {
      const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(c, 0), 1 / 2.4) - 0.055;
      return clamp(Math.round(v * 255), 0, 255);
    };
    return { r: enc(lin[0]), g: enc(lin[1]), b: enc(lin[2]) };
  }

  function parseColor(raw) {
    if (typeof raw !== "string") return null;
    const s = raw.trim().toLowerCase();
    if (!s) return null;

    if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, s)) {
      const [r, g, b] = NAMED_COLORS[s];
      return { r, g, b, a: 1 };
    }

    if (s[0] === "#") {
      const hex = s.slice(1);
      if (/^[0-9a-f]{3}$/.test(hex)) {
        return {
          r: parseInt(hex[0] + hex[0], 16),
          g: parseInt(hex[1] + hex[1], 16),
          b: parseInt(hex[2] + hex[2], 16),
          a: 1,
        };
      }
      if (/^[0-9a-f]{4}$/.test(hex)) {
        return {
          r: parseInt(hex[0] + hex[0], 16),
          g: parseInt(hex[1] + hex[1], 16),
          b: parseInt(hex[2] + hex[2], 16),
          a: parseInt(hex[3] + hex[3], 16) / 255,
        };
      }
      if (/^[0-9a-f]{6}$/.test(hex)) {
        return {
          r: parseInt(hex.slice(0, 2), 16),
          g: parseInt(hex.slice(2, 4), 16),
          b: parseInt(hex.slice(4, 6), 16),
          a: 1,
        };
      }
      if (/^[0-9a-f]{8}$/.test(hex)) {
        return {
          r: parseInt(hex.slice(0, 2), 16),
          g: parseInt(hex.slice(2, 4), 16),
          b: parseInt(hex.slice(4, 6), 16),
          a: parseInt(hex.slice(6, 8), 16) / 255,
        };
      }
      return null;
    }

    const rgbMatch = s.match(/^rgba?\(\s*([^)]+)\s*\)$/);
    if (rgbMatch) {
      const body = rgbMatch[1].trim();
      const slashParts = body.split("/");
      const channels = slashParts[0].trim().split(/[\s,]+/).filter(Boolean);
      if (channels.length < 3) return null;
      const r = parseChannel255(channels[0]);
      const g = parseChannel255(channels[1]);
      const b = parseChannel255(channels[2]);
      if (![r, g, b].every(Number.isFinite)) return null;
      const alphaRaw = slashParts.length > 1 ? slashParts[1] : channels[3];
      return { r, g, b, a: parseAlpha(alphaRaw) };
    }

    // oklab()/oklch(): Chromium also reports computed colors in these spaces when authored that way
    const okMatch = s.match(/^ok(lab|lch)\(\s*([^)]+)\s*\)$/);
    if (okMatch) {
      const slashParts = okMatch[2].split("/");
      const ch = slashParts[0].trim().split(/\s+/).filter(Boolean);
      if (ch.length < 3 || ch.some((c) => c === "from")) return null;
      const num = (str, pctScale) => {
        const t = str.trim();
        if (t === "none") return 0;
        const n = parseFloat(t);
        if (!Number.isFinite(n)) return NaN;
        return t.endsWith("%") ? (n / 100) * pctScale : n;
      };
      const rawL = num(ch[0], 1);
      if (!Number.isFinite(rawL)) return null;
      const L = clamp(rawL, 0, 1);
      let A;
      let B;
      if (okMatch[1] === "lab") {
        A = num(ch[1], 0.4);
        B = num(ch[2], 0.4);
      } else {
        const rawC = num(ch[1], 0.4);
        if (!Number.isFinite(rawC)) return null;
        const C = Math.max(0, rawC);
        const H = (parseHueDeg(ch[2]) * Math.PI) / 180;
        A = C * Math.cos(H);
        B = C * Math.sin(H);
      }
      if (![L, A, B].every(Number.isFinite)) return null;
      const rgb = oklabToSrgb(L, A, B);
      return { ...rgb, a: parseAlpha(slashParts[1]) };
    }

    const hslMatch = s.match(/^hsla?\(\s*([^)]+)\s*\)$/);
    if (hslMatch) {
      const body = hslMatch[1].trim();
      const slashParts = body.split("/");
      const channels = slashParts[0].trim().split(/[\s,]+/).filter(Boolean);
      if (channels.length < 3) return null;
      const h = parseHueDeg(channels[0]);
      const sat = channels[1].trim() === "none" ? 0 : parseFloat(channels[1]);
      const lig = channels[2].trim() === "none" ? 0 : parseFloat(channels[2]);
      if (![h, sat, lig].every(Number.isFinite)) return null;
      const rgb = hslToRgb(h, clamp(sat / 100, 0, 1), clamp(lig / 100, 0, 1));
      const alphaRaw = slashParts.length > 1 ? slashParts[1] : channels[3];
      return { ...rgb, a: parseAlpha(alphaRaw) };
    }

    if (BROWSER_COLOR_RE.test(s)) return parseColorWithBrowser(s);

    return null;
  }

  // lab() / lch() / hwb() / color() / color-mix(): Chromium also *computes* colors into some of these
  // spaces, which left them unparsed and skipped by the contrast guard. The browser converts them: a
  // 1x1 canvas fill read back as sRGB (gamut-clamped). Cached; returns null outside a browser (Node).
  const BROWSER_COLOR_RE = /^(?:lab|lch|hwb|color|color-mix)\(/;
  const BROWSER_COLOR_CACHE_MAX = 512;
  const browserColorCache = new Map();
  let colorProbe; // undefined: not tried yet; null: unavailable

  function getColorProbe() {
    if (colorProbe !== undefined) return colorProbe;
    colorProbe = null;
    try {
      if (typeof OffscreenCanvas === "function") {
        colorProbe = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }) || null;
      }
    } catch {
      colorProbe = null;
    }
    return colorProbe;
  }

  function parseColorWithBrowser(s) {
    if (browserColorCache.has(s)) return browserColorCache.get(s);
    let result = null;
    // var() / currentColor cannot be resolved without an element; light-dark() needs a color-scheme
    if (!/var\(|currentcolor|light-dark\(/.test(s)) {
      const ctx = getColorProbe();
      const supported =
        typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports("color", s);
      if (ctx && supported) {
        try {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = "#000";
          ctx.fillStyle = s; // an unparseable value is ignored by the canvas
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          result = { r: d[0], g: d[1], b: d[2], a: Math.round((d[3] / 255) * 1000) / 1000 };
        } catch {
          result = null;
        }
      }
    }
    if (browserColorCache.size >= BROWSER_COLOR_CACHE_MAX) browserColorCache.clear();
    browserColorCache.set(s, result);
    return result;
  }

  function toHex2(n) {
    return clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  }

  function formatColor(rgba) {
    const r = clamp(Math.round(rgba.r), 0, 255);
    const g = clamp(Math.round(rgba.g), 0, 255);
    const b = clamp(Math.round(rgba.b), 0, 255);
    const a = rgba.a === undefined ? 1 : clamp(rgba.a, 0, 1);
    if (a >= 0.999) {
      return `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;
    }
    const aStr = Number(a.toFixed(3)).toString();
    return `rgba(${r}, ${g}, ${b}, ${aStr})`;
  }

  function linearizeChannel(c255) {
    const c = c255 / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(r, g, b) {
    return (
      0.2126 * linearizeChannel(r) +
      0.7152 * linearizeChannel(g) +
      0.0722 * linearizeChannel(b)
    );
  }

  function contrastRatio(c1, c2) {
    const l1 = relativeLuminance(c1.r, c1.g, c1.b);
    const l2 = relativeLuminance(c2.r, c2.g, c2.b);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
  }

  /** Alpha-composites fg over an opaque bg (source-over), returning an opaque color. */
  function compositeOver(fg, bg) {
    const a = fg.a ?? 1;
    return {
      r: Math.round(fg.r * a + bg.r * (1 - a)),
      g: Math.round(fg.g * a + bg.g * (1 - a)),
      b: Math.round(fg.b * a + bg.b * (1 - a)),
      a: 1,
    };
  }

  /** Contrast of a possibly translucent foreground as actually rendered over an opaque background. */
  function effectiveContrast(fg, bg) {
    const a = fg.a ?? 1;
    return contrastRatio(a < 1 ? compositeOver(fg, bg) : fg, bg);
  }

  // Bisects HSL lightness from `fromL` toward `toL` (0 = black, 1 = white) for the smallest change
  // that reaches minRatio. Relative luminance is monotonic in HSL lightness at fixed hue/saturation.
  function searchLightness(h, s, alpha, fromL, toL, bg, minRatio) {
    const extreme = { ...hslToRgb(h, s, toL), a: alpha };
    const extremeRatio = effectiveContrast(extreme, bg);
    if (extremeRatio < minRatio) {
      return { ok: false, color: extreme, ratio: extremeRatio, delta: Math.abs(toL - fromL) };
    }
    let near = fromL;
    let far = toL;
    let best = extreme;
    let bestRatio = extremeRatio;
    for (let i = 0; i < 16; i++) {
      const mid = (near + far) / 2;
      const candidate = { ...hslToRgb(h, s, mid), a: alpha };
      const ratio = effectiveContrast(candidate, bg);
      if (ratio >= minRatio) {
        best = candidate;
        bestRatio = ratio;
        far = mid;
      } else {
        near = mid;
      }
    }
    return { ok: true, color: best, ratio: bestRatio, delta: Math.abs(far - fromL) };
  }

  /**
   * Returns a color with the same hue as `fg` whose rendered contrast against `bg` is >= minRatio,
   * changing lightness as little as possible. Searches BOTH directions (lighter and darker) instead of
   * guessing from background luminance, and never returns a color with lower contrast than the input:
   * when the target is unreachable (e.g. 7:1 on a mid-luminance background) it returns the best
   * achievable color, or the original if nothing beats it.
   */
  function ensureContrast(fg, bg, minRatio = 4.5, opts) {
    const alpha = fg.a ?? 1;
    const original = { r: fg.r, g: fg.g, b: fg.b, a: alpha };
    if (alpha <= 0) return original;
    const originalRatio = effectiveContrast(original, bg);
    if (originalRatio >= minRatio) return original;

    const { h, s, l } = rgbToHsl(fg.r, fg.g, fg.b);
    // Keep alpha on very faint colors (< 0.2) or when requested; for semi-translucent body text
    // (>= 0.2), try keeping alpha first and fall back to opaque only if needed to reach contrast.
    const preserveAlpha = Boolean(opts && opts.preserveAlpha) || alpha < 0.2;
    const alphas = alpha < 1 ? (preserveAlpha ? [alpha] : [alpha, 1]) : [1];
    let fallback = null;
    for (const a of alphas) {
      const lighter = searchLightness(h, s, a, l, 1, bg, minRatio);
      const darker = searchLightness(h, s, a, l, 0, bg, minRatio);
      const hits = [lighter, darker].filter((c) => c.ok);
      if (hits.length > 0) {
        hits.sort((x, y) => x.delta - y.delta);
        return hits[0].color;
      }
      for (const c of [lighter, darker]) {
        if (!fallback || c.ratio > fallback.ratio) fallback = c;
      }
    }
    return fallback && fallback.ratio > originalRatio ? fallback.color : original;
  }

  // Weight for handing one lightness rule over to the next across [lo, hi] instead of at a single
  // cut-off: 0 at or below lo, 1 at or above hi. A hard cut made neighbouring inputs land far apart
  // (#777 kept as is while #888 dropped to ~#3c3c3c), so a lighter control rendered darker than a
  // slightly darker one beside it.
  function handoff(l, lo, hi) {
    if (l <= lo) return 0;
    if (l >= hi) return 1;
    return (l - lo) / (hi - lo);
  }

  function mix(x, y, w) {
    return x + (y - x) * w;
  }

  /**
   * A saturated color that is neither near-black nor a pastel. In SVG paint (fill/stroke/stop-color/flood-color)
   * this is a brand, status or artwork color (YouTube's red play button, Reddit's #ff4500 logo): it only needs
   * non-text contrast (WCAG 1.4.11, 3:1), not the text level, or red turns pink and orange turns brown.
   */
  function isSaturatedColor(rgba) {
    if (!rgba || rgba.a === 0) return false;
    const { s, l } = rgbToHsl(rgba.r, rgba.g, rgba.b);
    return s >= 0.35 && l > 0.15 && l < 0.85;
  }

  /** opts for transformValueColors on SVG paint: saturated colors use the "ring" (3:1) role. */
  function paintOpts(opts) {
    return Object.assign({}, opts, { paint: true });
  }

  function transformColor(rgba, role, targetTheme, opts) {
    if (!rgba) return null;
    if (rgba.a === 0) return rgba;
    const { h, s, l } = rgbToHsl(rgba.r, rgba.g, rgba.b);
    const a = rgba.a;
    const textTarget = (opts && opts.textContrast) || DEFAULT_TEXT_CONTRAST;
    const maxChannel = Math.max(rgba.r, rgba.g, rgba.b);
    const chroma = maxChannel - Math.min(rgba.r, rgba.g, rgba.b);
    // Near-black/near-white tints report inflated HSL saturation (#101418 is "20%" saturated), so text
    // neutrality is judged by chroma too. Neutral text is mirrored to a near-white/near-black like native
    // dark themes do, instead of being lifted only to the bare contrast threshold (a dull slate gray).
    const neutralText = s < 0.15 || chroma < 24;

    // "ring" (outline / focus indicators): non-text contrast (WCAG 1.4.11, 3:1), preserving subtle low-alpha rings
    if (role === "ring") {
      if (targetTheme === "dark") {
        if (l < 0.25 && s < 0.15 && a < 0.45) return { r: 255, g: 255, b: 255, a };
        if (l < 0.58 && s < 0.15) {
          const t = l / 0.58;
          const nextL = 0.85 - t * 0.25;
          return ensureContrast({ ...hslToRgb(h, s, nextL), a }, DARK_CANVAS_RGB, RING_CONTRAST, { preserveAlpha: a < 0.5 });
        }
        return ensureContrast(rgba, DARK_CANVAS_RGB, RING_CONTRAST, { preserveAlpha: a < 0.5 });
      }
      if (l > 0.85 && s < 0.15 && a < 0.5) return { r: 0, g: 0, b: 0, a };
      if (l > 0.45 && s < 0.15) {
        const t = (l - 0.45) / 0.55;
        const nextL = 0.42 - t * 0.33;
        return ensureContrast({ ...hslToRgb(h, s, nextL), a }, LIGHT_CANVAS_RGB, RING_CONTRAST, { preserveAlpha: a < 0.5 });
      }
      return ensureContrast(rgba, LIGHT_CANVAS_RGB, RING_CONTRAST, { preserveAlpha: a < 0.5 });
    }

    // "shadow" (box-shadow / text-shadow): keep dark drop shadows dark instead of turning them into white/gray glows
    if (role === "shadow") {
      if (targetTheme === "dark") {
        if (l > 0.5) {
          const t = (l - 0.5) / 0.5;
          const nextL = 0.22 - t * 0.16;
          return { ...hslToRgb(h, Math.min(s, 0.35), nextL), a };
        }
        return rgba;
      }
      if (l > 0.85 && s < 0.15 && a < 0.5) {
        return { r: 0, g: 0, b: 0, a };
      }
      return rgba;
    }

    if (targetTheme === "dark") {
      if (role === "bg") {
        // Light surfaces fold to dark ones (white -> L 0.075); dark ones stay. The fold is spread
        // over 0.42..0.58 instead of cut at 0.5 (see handoff).
        if (l > 0.42) {
          const w = handoff(l, 0.42, 0.58);
          const darkL = 0.24 - ((l - 0.5) / 0.5) * 0.165;
          return { ...hslToRgb(h, mix(s, Math.min(s, 0.42), w), mix(l, darkL, w)), a };
        }
        // Faint black tint ("darken what's underneath": hover/selected states) -> faint white tint.
        // Heavier black overlays (alpha > 0.25, e.g. Material's 0.32 modal scrim) stay black: turning
        // a scrim white would wash the whole page out behind dialogs.
        if (l < 0.15 && s < 0.15 && a <= TINT_MAX_ALPHA) {
          return { r: 255, g: 255, b: 255, a };
        }
        return rgba;
      }
      if (role === "text") {
        // Dark neutral text is mirrored to near-white, handing over to "keep as is" across 0.5..0.66
        if (neutralText && l < 0.66) {
          const mirroredL = 0.91 - (l / 0.58) * 0.27;
          const nextL = mix(mirroredL, l, handoff(l, 0.5, 0.66));
          return ensureContrast({ ...hslToRgb(h, s, nextL), a }, DARK_CANVAS_RGB, textTarget);
        }
        // Colored or already-light text: keep it unless it misses the level's target on the dark canvas
        return ensureContrast(rgba, DARK_CANVAS_RGB, textTarget);
      }
      if (l > 0.38) {
        const w = handoff(l, 0.38, 0.52);
        const darkL = 0.34 - ((l - 0.45) / 0.55) * 0.15;
        return { ...hslToRgb(h, mix(s, Math.min(s, 0.4), w), mix(l, darkL, w)), a };
      }
      if (l < 0.25 && s < 0.15 && a < 0.45) {
        return { r: 255, g: 255, b: 255, a };
      }
      return rgba;
    }

    // targetTheme === "light"
    if (role === "bg") {
      // Keep dark translucent modal scrims dark instead of turning them into white fog behind dialogs.
      // A tinted near-black above SCRIM_TINTED_MAX_ALPHA is a frosted surface and folds like any panel.
      if (l < 0.15 && s < 0.15 && a >= 0.3 && a < 0.9 &&
          (maxChannel <= SCRIM_PURE_BLACK_MAX || a <= SCRIM_TINTED_MAX_ALPHA)) {
        return rgba;
      }
      // Vivid accents (badges, buttons: Reddit's #d93900 notification badge) keep their hue and saturation
      // instead of folding into a pastel; they only get light enough for the flipped dark text to read on them.
      if (a >= 0.9 && l >= 0.3 && l < 0.58 && s >= 0.5 && chroma >= ACCENT_MIN_CHROMA) {
        return ensureContrast(rgba, LIGHT_TARGET_TEXT_RGB, ACCENT_TEXT_CONTRAST);
      }
      // Dark surfaces fold to light ones, handing over to "keep as is" across 0.42..0.58
      if (l < 0.58) {
        const w = handoff(l, 0.42, 0.58);
        const lightL = 0.99 - (l / 0.5) * 0.14;
        // Slightly boost alpha on mid-translucent dark panels so they stay crisp over hero images instead of milky fog
        const lightA = a >= 0.45 && a < 0.92 ? Math.min(0.95, a + 0.15) : a;
        return { ...hslToRgb(h, mix(Math.min(s, 0.45), s, w), mix(lightL, l, w)), a: mix(lightA, a, w) };
      }
      if (l > 0.85 && s < 0.15) {
        return { r: 24, g: 24, b: 24, a };
      }
      return rgba;
    }
    if (role === "text") {
      if (l > 0.45) {
        if (neutralText) {
          const t = (l - 0.45) / 0.55;
          const nextL = 0.42 - t * 0.33;
          return ensureContrast({ ...hslToRgb(h, s, nextL), a }, LIGHT_CANVAS_RGB, textTarget);
        }
        return ensureContrast(rgba, LIGHT_CANVAS_RGB, textTarget);
      }
      if (l < 0.18 && s < 0.15) {
        return { r: 245, g: 245, b: 245, a };
      }
      return ensureContrast(rgba, LIGHT_CANVAS_RGB, textTarget);
    }
    if (l < 0.62) {
      const w = handoff(l, 0.48, 0.62);
      const lightL = 0.87 - (l / 0.55) * 0.19;
      return { ...hslToRgb(h, mix(Math.min(s, 0.4), s, w), mix(lightL, l, w)), a };
    }
    // Translucent white hairlines/dividers (e.g. rgba(255,255,255,0.1) on dark sites) are a
    // "lighten what's underneath" operator: on a light page the equivalent is the same alpha of black.
    if (l > 0.85 && s < 0.15 && a < 0.5) {
      return { r: 0, g: 0, b: 0, a };
    }
    return rgba;
  }

  // Skips quoted strings, url(...), and var(...); only matches standalone named colors not joined by hyphens/underscores/digits.
  // var(...) allows two levels of nested parentheses so fallbacks like var(--x, rgba(0,0,0,.5)) or
  // var(--a, var(--b, #fff)) are captured whole (alternation branches start with disjoint chars: no backtracking blow-up).
  const VALUE_TOKEN_RE =
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|var\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|#[0-9a-fA-F]{3,8}(?![0-9a-fA-F_-])|rgba?\(\s*[^)]+\)|hsla?\(\s*[^)]+\)|ok(?:lab|lch)\(\s*[^)]+\)|(?<![a-zA-Z0-9_-])(?:lab|lch|hwb|color)\(\s*[^()]+\)|(?<![a-zA-Z0-9_-])[a-zA-Z]{3,20}(?![a-zA-Z0-9_-])/gi;

  function transformVarFallback(varToken, role, targetTheme, opts) {
    const inner = varToken.slice(4, -1);
    const commaIdx = inner.indexOf(",");
    // Already our own per-role wrapper: leave it whole so its fallback is not wrapped again
    if (inner.trim().startsWith("--dark-inverter-")) return varToken;
    let next = varToken;
    if (commaIdx !== -1) {
      const varName = inner.slice(0, commaIdx);
      const fallback = inner.slice(commaIdx + 1);
      const nextFallback = transformValueColors(fallback, role, targetTheme, opts);
      if (nextFallback !== fallback) next = `var(${varName},${nextFallback})`;
    }
    // Background/text uses of a hue-named palette variable read its per-role variant first (see ROLE_VARIANT_PREFIX)
    const name = (commaIdx === -1 ? inner : inner.slice(0, commaIdx)).trim();
    if ((role === "bg" || role === "text") && /^--[\w-]+$/.test(name) && !name.startsWith("--dark-inverter-") &&
        customPropertyNameRole(name) === undefined) {
      next = `var(${roleVariantName(name, role)}, ${next})`;
    }
    return next;
  }

  function transformValueColors(value, role, targetTheme, opts) {
    if (typeof value !== "string" || !value) return value;
    let changed = false;
    const out = value.replace(VALUE_TOKEN_RE, (token) => {
      if (token[0] === '"' || token[0] === "'") return token;
      const lower = token.toLowerCase();
      if (lower.startsWith("url(")) {
        return token;
      }
      if (lower.startsWith("var(")) {
        const nextVar = transformVarFallback(token, role, targetTheme, opts);
        if (nextVar !== token) changed = true;
        return nextVar;
      }
      const parsed = parseColor(token);
      if (!parsed) return token;
      const tokenRole = opts && opts.paint && isSaturatedColor(parsed) ? "ring" : role;
      const next = transformColor(parsed, tokenRole, targetTheme, opts);
      if (!next) return token;
      const formatted = formatColor(next);
      if (formatted !== lower) changed = true;
      return formatted;
    });
    return changed ? out : value;
  }

  // Bare channel triplets ("12, 16, 20" / "255 255 255") that pages wrap as rgb(var(--x)) or rgba(var(--x), a)
  // (Instagram's --ig-*, Bootstrap 5's --bs-*-rgb). Anchored with bounded repeats: no backtracking blow-up.
  const CHANNEL_TRIPLET_RE = /^(\d{1,3})\s*([,\s])\s*(\d{1,3})\s*\2\s*(\d{1,3})$/;

  function parseChannelTriplet(val) {
    const m = CHANNEL_TRIPLET_RE.exec(val.trim());
    if (!m) return null;
    const r = Number(m[1]);
    const g = Number(m[3]);
    const b = Number(m[4]);
    if (r > 255 || g > 255 || b > 255) return null;
    return { color: { r, g, b, a: 1 }, sep: m[2] === "," ? ", " : " " };
  }

  /** New triplet text for a channel-triplet custom property, or null when it is left alone. */
  function transformChannelTriplet(propLower, triplet, targetTheme, opts) {
    // Only a name that says what the color is for: bare number triplets are also offsets, ratios and so on
    const role = customPropertyNameRole(propLower);
    if (!role) return null;
    const next = transformColor(triplet.color, role, targetTheme, opts);
    if (!next) return null;
    const { r, g, b } = triplet.color;
    const before = [r, g, b].join(triplet.sep);
    const after = [next.r, next.g, next.b].map((n) => clamp(Math.round(n), 0, 255)).join(triplet.sep);
    return after !== before ? after : null;
  }

  function extractFirstColorFromValue(value, depth = 0) {
    if (typeof value !== "string" || depth > 4) return null;
    const re = new RegExp(VALUE_TOKEN_RE.source, VALUE_TOKEN_RE.flags);
    let m;
    while ((m = re.exec(value)) !== null) {
      const token = m[0];
      if (token[0] === '"' || token[0] === "'") continue;
      const lower = token.toLowerCase();
      if (lower.startsWith("url(")) continue;
      if (lower.startsWith("var(")) {
        const inner = token.slice(4, -1);
        const commaIdx = inner.indexOf(",");
        if (commaIdx !== -1) {
          const found = extractFirstColorFromValue(inner.slice(commaIdx + 1), depth + 1);
          if (found) return found;
        }
        continue;
      }
      const parsed = parseColor(token);
      if (parsed) return parsed;
    }
    return null;
  }

  function isColorLikeCustomPropValue(val) {
    const trimmed = val.trim();
    if (!trimmed) return false;
    // Reject font stacks / quoted strings / URLs
    if (trimmed.includes('"') || trimmed.includes("'") || /url\(/i.test(trimmed)) {
      return false;
    }
    // Accept pure color literal, CSS gradient, or shadow/border-like expression containing a literal color
    if (parseColor(trimmed)) return true;
    if (/gradient\(/i.test(trimmed)) return true;
    if (/(?:#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|ok(?:lab|lch)\(|(?<![\w-])(?:lab|lch|hwb|color)\()/i.test(trimmed)) return true;
    return false;
  }

  // Role implied by a custom property's name alone: a role, null (never transform), or undefined (the name
  // gives no hint, so the role is guessed from the color's lightness).
  const NAME_ROLE_PATTERNS = [
    // daisyUI: "--color-base-100" is its surface scale and "--color-*-content" the text drawn on a color
    ["bg", /bg|background|surface|canvas|panel|card|sheet|overlay|backdrop|scrim|header|footer|sidebar|menu|modal|dialog|popover|chip|pill|raised|layer|(?<=colou?r[-_])base[-_]?\d+/g],
    ["border", /border|divider|outline|stroke|ring|separator|shadow|hairline|line/g],
    ["text", /text|fg|foreground|ink|link|heading|title|label|icon|placeholder|(?<=colou?r[-_][\w-]*)content/g],
  ];
  // Generic words and modifiers: they say "a color" but not which part ("--bg-muted" is still a background)
  const WEAK_TEXT_NAME_RE = /color|accent|muted|subtle|disabled|action/;
  // Name ends in a hue or neutral, optionally with a shade step: "-gray-950", "-white", "-blue3", "-slate-a5"
  const PALETTE_NAME_RE =
    /[-_](?:white|black|gr[ae]y|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brown|magenta|mauve|sage|olive|sand|tomato|crimson|plum|iris|jade|grass|mint)(?:[-_]?a?\d{1,4})?$/;
  // Material's "--md-sys-color-on-surface" / "--on-background": a color drawn ON that surface, i.e. a
  // foreground. "on-hover" / "on-focus" are states, not surfaces.
  const ON_SURFACE_RE = /[-_]on[-_](?!(?:hover|focus|active|press|click|select|check|open|disabled)(?![a-z]))/;
  const MEDIA_SURFACE_NAME_RE = /[-_](?:on|over)[-_](?:media|image|img|photo|video)(?![a-z])/i;

  function customPropertyNameRole(propName) {
    // "size" must end a word: a bare substring match also hit "--color-emphasized" (Wikipedia's heading
    // color), which then never got transformed and left every heading near-black on a dark page.
    if (/(?:^--.*(?:static|fixed|constant|always|brand-white|brand-black|font|family|anim|transition|duration|spacing|radius|size(?![a-z])|z-index))/i.test(propName)) {
      return null;
    }
    // Colors drawn over photos/video (Instagram's --ig-text-on-media) must keep contrast with the media, not the page
    if (MEDIA_SURFACE_NAME_RE.test(propName)) return null;
    // camelCase "on" + surface reads like "on-": Reddit's --color-brand-onBackground is the text on its brand color
    let name = propName.replace(/([-_]on)(?=[A-Z])/g, "$1-").toLowerCase();
    // Only the part before "on-" names what this color is ("--border-on-dark" is a border); with nothing
    // there it is the foreground of that surface.
    const on = ON_SURFACE_RE.exec(name);
    if (on) name = name.slice(0, on.index);
    // The last role word is the head noun: "--sidebar-text" is text and "--text-bg" a background.
    // Checking the bg words first made every "--card-title" / "--modal-text" / "--on-surface" a
    // background, which leaves dark text on a dark surface.
    let role;
    let end = -1;
    for (const [candidate, re] of NAME_ROLE_PATTERNS) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(name))) {
        if (m.index + m[0].length > end) {
          end = m.index + m[0].length;
          role = candidate;
        }
      }
    }
    if (role) return role;
    // A palette step ("--color-gray-950", "--color-white", "--gray-a5") is used for text and backgrounds
    // alike (Tailwind v4's bg-gray-950 and text-gray-950 read the same variable), so the generic word
    // "color" must not make it text: treating it as a palette gives it per-role variants instead.
    if (!on && PALETTE_NAME_RE.test(name)) return undefined;
    if (on || WEAK_TEXT_NAME_RE.test(name)) return "text";
    return undefined;
  }

  // Palette variables named only by hue ("--mf-blue3", "--gray-900") are often used both as a text color and
  // as a background, and a single guessed role breaks one of the two (MediaFire's dark-blue header turned
  // light blue because the shared variable was lightened for text). Each such variable also gets per-role
  // variants that background and text uses read first, falling back to the variable itself.
  const ROLE_VARIANT_PREFIX = { bg: "--dark-inverter-bg", text: "--dark-inverter-text" };

  function roleVariantName(varName, role) {
    return ROLE_VARIANT_PREFIX[role] + varName.slice(1);
  }

  function inferCustomPropertyRole(propName, sampleColor, targetTheme) {
    const named = customPropertyNameRole(propName);
    if (named !== undefined) return named;
    const { l } = rgbToHsl(sampleColor.r, sampleColor.g, sampleColor.b);
    if (targetTheme === "dark") {
      if (l > 0.65) return "bg";
      if (l < 0.35) return "text";
      return "border";
    }
    if (l < 0.35) return "bg";
    if (l > 0.65) return "text";
    return "border";
  }

  /**
   * Rewrites one custom property definition (from a stylesheet or an inline style="--x: …"). Returns
   * [[name, value], ...] with the property itself first (possibly unchanged) and then any per-role variants,
   * or null when nothing changes.
   */
  function transformCustomProperty(prop, val, targetTheme, opts) {
    const propLower = prop.toLowerCase();
    // A scrim variable is a dimming overlay: a light-theme light scrim (Drive's --gm3-sys-color-scrim: #e8e8e8)
    // folds dark like a background, but in a light target a scrim stays as authored rather than turning to fog.
    if (targetTheme === "light" && /scrim/.test(propLower)) return null;
    const triplet = parseChannelTriplet(val);
    if (triplet) {
      const next = transformChannelTriplet(prop, triplet, targetTheme, opts);
      return next === null ? null : [[prop, next]];
    }
    if (!isColorLikeCustomPropValue(val)) return null;
    const sample = extractFirstColorFromValue(val);
    if (!sample) return null;
    // Role helpers get the name as written: camelCase "onBackground" is only visible before lowercasing
    const role = inferCustomPropertyRole(prop, sample, targetTheme);
    if (!role) return null;
    const nextVal = transformValueColors(val, role, targetTheme, opts);
    const pairs = [[prop, nextVal]];
    if (customPropertyNameRole(prop) === undefined && !propLower.startsWith("--dark-inverter-")) {
      for (const variantRole of ["bg", "text"]) {
        if (variantRole === role) continue;
        const variantVal = transformValueColors(val, variantRole, targetTheme, opts);
        if (variantVal !== nextVal) pairs.push([roleVariantName(prop, variantRole), variantVal]);
      }
    }
    return nextVal !== val || pairs.length > 1 ? pairs : null;
  }

  function transformSingleDeclaration(rawDecl, targetTheme, opts) {
    const colonIdx = rawDecl.indexOf(":");
    if (colonIdx === -1) return null;
    const prop = rawDecl.slice(0, colonIdx).trim();
    const propLower = prop.toLowerCase();
    let val = rawDecl.slice(colonIdx + 1).trim();
    if (!prop || !val) return null;

    let important = "";
    const impMatch = val.match(/\s*!important\s*$/i);
    if (impMatch) {
      important = " !important";
      val = val.slice(0, impMatch.index).trim();
    }

    if (propLower.startsWith("--")) {
      const pairs = transformCustomProperty(prop, val, targetTheme, opts);
      if (!pairs) return null;
      const decls = pairs
        .filter(([name, v]) => name !== prop || v !== val)
        .map(([name, v]) => `${name}: ${v}${important};`);
      return decls.length ? decls.join(" ") : null;
    }

    const role = COLOR_PROP_ROLES.get(propLower);
    if (!role) return null;

    if (propLower === "background-image") {
      if (/url\(/i.test(val) || !/gradient\(/i.test(val)) return null;
      const nextVal = transformValueColors(val, "bg", targetTheme, opts);
      return nextVal !== val ? `background-image: ${nextVal}${important};` : null;
    }

    if (propLower === "background" && /url\(/i.test(val)) {
      const color = extractFirstColorFromValue(val);
      if (!color) return null;
      const transformed = transformColor(color, "bg", targetTheme, opts);
      return transformed ? `background-color: ${formatColor(transformed)}${important};` : null;
    }

    const nextVal = transformValueColors(val, role, targetTheme, SVG_PAINT_PROPS.has(propLower) ? paintOpts(opts) : opts);
    return nextVal !== val ? `${propLower}: ${nextVal}${important};` : null;
  }

  function stripCssComments(css) {
    return css.replace(/\/\*[\s\S]*?\*\//g, "");
  }

  function isSafePrelude(prelude) {
    return (
      prelude.length > 0 &&
      prelude.length <= MAX_PRELUDE_LENGTH &&
      !/<\/style/i.test(prelude)
    );
  }

  /**
   * Parses CSS text linearly into nested rules and declarations (supporting CSS Nesting and @media/@supports/@layer/@container),
   * emitting ONLY color-transformed declarations while skipping @font-face, @keyframes, video player HUDs, and malformed preludes.
   */
  function transformCssText(cssText, targetTheme, opts) {
    if (typeof cssText !== "string" || !cssText.trim()) return "";
    const clean = stripCssComments(cssText);

    function walkRuleBody(src, startIdx, endIdx, insideStyleRule) {
      const output = [];
      let i = startIdx;

      while (i < endIdx) {
        while (i < endIdx && /\s/.test(src[i])) i++;
        if (i >= endIdx) break;

        const itemStart = i;
        let quote = "";
        let paren = 0;
        while (i < endIdx) {
          const ch = src[i];
          if (ch === "\\" && i + 1 < endIdx) { i += 2; continue; }
          if (quote) {
            if (ch === quote) quote = "";
            i++;
            continue;
          }
          if (ch === '"' || ch === "'") { quote = ch; i++; continue; }
          if (ch === "(") { paren++; i++; continue; }
          if (ch === ")") { paren = Math.max(0, paren - 1); i++; continue; }
          if ((ch === "{" || ch === ";") && paren === 0) break;
          i++;
        }

        const chunk = src.slice(itemStart, i).trim();

        if (i >= endIdx || src[i] === ";") {
          // Declaration inside a style rule (or statement at-rule at top level)
          if (insideStyleRule && chunk) {
            const transformed = transformSingleDeclaration(chunk, targetTheme, opts);
            if (transformed) output.push(transformed);
          }
          if (i < endIdx && src[i] === ";") i++;
          continue;
        }

        // src[i] === '{' — find matching '}'
        const blockStart = i + 1;
        let depth = 1;
        i++;
        quote = "";
        while (i < endIdx && depth > 0) {
          const ch = src[i];
          if (ch === "\\" && i + 1 < endIdx) { i += 2; continue; }
          if (quote) {
            if (ch === quote) quote = "";
            i++;
            continue;
          }
          if (ch === '"' || ch === "'") { quote = ch; i++; continue; }
          if (ch === "{") depth++;
          else if (ch === "}") depth--;
          i++;
        }
        const blockEnd = depth === 0 ? i - 1 : i;

        if (!isSafePrelude(chunk)) continue;

        if (chunk[0] === "@") {
          if (SKIP_AT_RULES_RE.test(chunk)) continue;
          const inner = walkRuleBody(src, blockStart, blockEnd, insideStyleRule);
          if (inner) {
            output.push(`${chunk} {\n${inner}\n}`);
          }
        } else {
          if (VIDEO_PLAYER_SELECTOR_RE.test(chunk)) continue;
          const inner = walkRuleBody(src, blockStart, blockEnd, true);
          if (inner) {
            output.push(`${chunk} { ${inner} }`);
          }
        }
      }

      return output.join(insideStyleRule ? " " : "\n");
    }

    return walkRuleBody(clean, 0, clean.length, false);
  }

  return {
    parseColor,
    formatColor,
    rgbToHsl,
    hslToRgb,
    relativeLuminance,
    contrastRatio,
    compositeOver,
    effectiveContrast,
    CONTRAST_LEVELS,
    normalizeContrastLevel,
    contrastLevelToRatio,
    isLargeText,
    contrastTargetFor,
    stylesheetTextContrast,
    ensureContrast,
    isSaturatedColor,
    paintOpts,
    transformColor,
    transformValueColors,
    transformCustomProperty,
    transformCssText,
  };
});
