// site-matcher.js — Shared URL pattern parser, matcher, storage normalizer, toggle helper, and MV3 registration planner.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.DarkInverterMatcher = api;
})(typeof globalThis !== "undefined" ? globalThis : self, function () {
  "use strict";

  const MAX_PATTERN_LENGTH = 512;
  const MAX_TAG_LENGTH = 32;
  const MAX_TAGS_PER_SITE = 12;
  const MAX_EXCLUDES_PER_SITE = 20;
  const MAX_EXCLUDE_LENGTH = 256;
  const ALLOWED_SCHEMES = new Set(["http:", "https:", "*:"]);
  const ALL_DIGITS_HOST_RE = /^\d+(?:\.\d+)*$/;
  const HOST_LABEL_RE = /^[a-z0-9*](?:[a-z0-9*-]*[a-z0-9*])?$/;
  const NON_HIERARCHICAL_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d+(?:[/?#]|$))/;
  const INVALID_PATH_CHARS_RE = /[\\\x00-\x1f\x7f<>"{}|^`]/;
  const MULTI_PART_PUBLIC_SUFFIXES = new Set([
    "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "net.uk",
    "com.au", "net.au", "org.au", "edu.au", "gov.au",
    "co.jp", "ne.jp", "or.jp", "ac.jp", "go.jp",
    "co.kr", "or.kr", "ne.kr",
    "com.br", "net.br", "org.br",
    "com.cn", "net.cn", "org.cn",
    "com.tw", "org.tw", "com.hk", "com.sg", "com.mx", "com.vn",
    "co.in", "co.nz", "co.za", "co.id",
  ]);

  function isHttpUrl(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url);
  }

  function isValidIpv4(host) {
    const parts = host.split(".");
    if (parts.length !== 4) return false;
    return parts.every((p) => {
      if (!/^\d{1,3}$/.test(p)) return false;
      const n = Number(p);
      return n >= 0 && n <= 255;
    });
  }

  function globMatch(pattern, text) {
    let pi = 0;
    let ti = 0;
    let starIdx = -1;
    let matchIdx = 0;

    while (ti < text.length) {
      if (pi < pattern.length && pattern[pi] === text[ti]) {
        pi++;
        ti++;
      } else if (pi < pattern.length && pattern[pi] === "*") {
        starIdx = pi;
        matchIdx = ti;
        pi++;
      } else if (starIdx !== -1) {
        pi = starIdx + 1;
        matchIdx++;
        ti = matchIdx;
      } else {
        return false;
      }
    }

    while (pi < pattern.length && pattern[pi] === "*") {
      pi++;
    }
    return pi === pattern.length;
  }

  function collapseStars(str) {
    return str.replace(/\*{2,}/g, "*");
  }

  function formatNormalized(parsed) {
    const schemePart = parsed.scheme === "*:" ? "" : `${parsed.scheme}//`;
    const portPart = parsed.port ? `:${parsed.port}` : "";
    const pathPart = parsed.path || "";
    const queryPart = parsed.query || "";
    const hashPart = parsed.hash || "";
    return `${schemePart}${parsed.host}${portPart}${pathPart}${queryPart}${hashPart}`;
  }

  function parseSitePattern(raw) {
    if (typeof raw !== "string") {
      return { ok: false, error: "Pattern must be a string." };
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, error: "Enter a domain or URL pattern." };
    }
    if (trimmed.length > MAX_PATTERN_LENGTH) {
      return { ok: false, error: `Pattern is too long (max ${MAX_PATTERN_LENGTH} characters).` };
    }
    if (/\s/.test(trimmed)) {
      return { ok: false, error: "Pattern cannot contain whitespace." };
    }

    let scheme = "*:";
    let rest = trimmed;

    const schemeMatch = rest.match(/^([a-zA-Z][a-zA-Z0-9+.-]*|\*):\/\//);
    if (schemeMatch) {
      const candidateScheme = schemeMatch[1].toLowerCase() + ":";
      if (!ALLOWED_SCHEMES.has(candidateScheme)) {
        return { ok: false, error: "Only http://, https://, or *:// patterns are supported." };
      }
      scheme = candidateScheme;
      rest = rest.slice(schemeMatch[0].length);
    } else if (NON_HIERARCHICAL_SCHEME_RE.test(rest)) {
      return { ok: false, error: "Only http://, https://, or domain patterns are supported." };
    }

    if (!rest) {
      return { ok: false, error: "Missing host name in pattern." };
    }

    let hash = "";
    const hashIdx = rest.indexOf("#");
    if (hashIdx !== -1) {
      hash = collapseStars(rest.slice(hashIdx));
      rest = rest.slice(0, hashIdx);
    }

    let query = "";
    const queryIdx = rest.indexOf("?");
    if (queryIdx !== -1) {
      query = collapseStars(rest.slice(queryIdx));
      rest = rest.slice(0, queryIdx);
    }

    let path = "";
    const pathIdx = rest.indexOf("/");
    if (pathIdx !== -1) {
      path = collapseStars(rest.slice(pathIdx));
      rest = rest.slice(0, pathIdx);
    }

    if (INVALID_PATH_CHARS_RE.test(path)) {
      return { ok: false, error: "Path contains invalid URL characters." };
    }

    if (path === "/") {
      path = "";
    }

    const authority = rest;
    if (!authority || authority.includes("@")) {
      return { ok: false, error: "Invalid host name." };
    }

    let host = authority;
    let port = "";
    let isIpv6 = false;
    if (authority.startsWith("[")) {
      const closeIdx = authority.indexOf("]");
      if (closeIdx === -1) {
        return { ok: false, error: "Invalid IPv6 address in pattern." };
      }
      host = authority.slice(0, closeIdx + 1).toLowerCase();
      const afterBracket = authority.slice(closeIdx + 1);
      if (afterBracket) {
        if (!afterBracket.startsWith(":")) {
          return { ok: false, error: "Invalid host name." };
        }
        port = afterBracket.slice(1);
      }
      isIpv6 = true;
    } else {
      const colonIdx = authority.lastIndexOf(":");
      if (colonIdx !== -1) {
        host = authority.slice(0, colonIdx);
        port = authority.slice(colonIdx + 1);
      }
    }

    if (port !== "") {
      if (!/^\d{1,5}$/.test(port)) {
        return { ok: false, error: "Invalid port number." };
      }
      const portNum = Number(port);
      if (portNum < 1 || portNum > 65535) {
        return { ok: false, error: "Port must be between 1 and 65535." };
      }
      port = String(portNum);
      if ((scheme === "https:" && port === "443") || (scheme === "http:" && port === "80")) {
        port = "";
      }
    }

    if (isIpv6) {
      try {
        const testScheme = scheme === "*:" ? "https:" : scheme;
        const parsedIpv6 = new URL(`${testScheme}//${host}${port ? ":" + port : ""}/`);
        host = parsedIpv6.hostname.toLowerCase();
      } catch {
        return { ok: false, error: "Enter a valid IPv6 address." };
      }
    } else {
      host = collapseStars(host.toLowerCase());
      if (!host || host === "*" || host.startsWith(".") || host.endsWith(".") || host.includes("..")) {
        return { ok: false, error: "Enter a valid domain or subdomain (e.g. example.com or *.example.com)." };
      }

      const labels = host.split(".");
      for (const label of labels) {
        if (!HOST_LABEL_RE.test(label)) {
          return { ok: false, error: "Host contains invalid characters." };
        }
      }

      const lastLabel = labels[labels.length - 1];
      if (lastLabel.includes("*")) {
        return { ok: false, error: "Top-level domain cannot be a wildcard." };
      }

      if (ALL_DIGITS_HOST_RE.test(host)) {
        if (!isValidIpv4(host)) {
          return { ok: false, error: "Enter a valid IPv4 address or domain name." };
        }
      } else if (host.includes("*")) {
        let lastWildcardIdx = -1;
        for (let i = 0; i < labels.length; i++) {
          if (labels[i].includes("*")) lastWildcardIdx = i;
        }
        if (labels.length - 1 - lastWildcardIdx < 2) {
          return { ok: false, error: "Subdomain wildcard must specify a full domain (e.g. *.example.com)." };
        }
      } else if (host !== "localhost" && labels.length < 2) {
        return { ok: false, error: "Enter a full domain (e.g. example.com) or localhost." };
      }
    }

    try {
      const testHost = host.replace(/\*/g, "x");
      const testPath = path.replace(/\*/g, "x");
      const testScheme = scheme === "*:" ? "https:" : scheme;
      new URL(`${testScheme}//${testHost}${port ? ":" + port : ""}${testPath || "/"}`);
    } catch {
      return { ok: false, error: "Invalid URL pattern syntax." };
    }

    const parsed = {
      ok: true,
      scheme,
      host,
      port,
      path,
      query,
      hash,
      normalized: "",
    };
    parsed.normalized = formatNormalized(parsed);
    return parsed;
  }

  function normalizePatternString(raw) {
    const parsed = parseSitePattern(raw);
    return parsed.ok ? parsed.normalized : null;
  }

  function normalizeTags(rawTags) {
    const items = Array.isArray(rawTags)
      ? rawTags
      : typeof rawTags === "string"
        ? rawTags.split(",")
        : [];
    const seen = new Set();
    const out = [];
    for (const item of items) {
      if (typeof item !== "string") continue;
      const cleaned = item.trim().slice(0, MAX_TAG_LENGTH);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
      if (out.length >= MAX_TAGS_PER_SITE) break;
    }
    return out;
  }

  /**
   * Site theme modes:
   *   "dynamic" — recolor to dark (CSS engine)
   *   "invert"  — filter-invert to dark
   *   "light"   — recolor a dark page to light (CSS engine)
   */
  function normalizeMode(mode) {
    return mode === "invert" || mode === "light" ? mode : "dynamic";
  }

  /** `detect`: skip pages that already have the target theme (default on). */
  function normalizeDetect(detect) {
    return detect !== false;
  }

  /** Per-site contrast override: null (inherit global), "off", "AA", "AAA", or numeric ratio 3..18 (18 is about pure white on the dark canvas). */
  function normalizeSiteContrast(val) {
    if (val === null || val === undefined || val === "") return null;
    if (val === "off" || val === "AA" || val === "AAA") return val;
    const n = typeof val === "number" ? val : typeof val === "string" && /^\d+(?:\.\d+)?$/.test(val.trim()) ? Number(val) : NaN;
    if (Number.isFinite(n)) {
      if (n <= 0) return "off";
      const clamped = Math.min(18, Math.max(3, Math.round(n * 10) / 10));
      if (clamped === 4.5) return "AA";
      if (clamped === 7) return "AAA";
      return clamped;
    }
    return null;
  }

  /**
   * Resolves the Auto-Contrast level from storage: { contrastLevel: "off" | "AA" | "AAA" | number }.
   * Optional per-site `siteContrast` takes precedence when set (non-null).
   * Migrates the legacy boolean `autoContrast` (false -> "off"); new installs default to "AAA".
   */
  function resolveContrastLevel(stored, siteContrast) {
    const siteNorm = normalizeSiteContrast(siteContrast);
    if (siteNorm !== null) return siteNorm;
    const globalNorm = normalizeSiteContrast(stored && stored.contrastLevel);
    if (globalNorm !== null) return globalNorm;
    if (stored && stored.autoContrast === false) return "off";
    return "AAA";
  }

  function contrastLevelToRatio(level) {
    const norm = normalizeSiteContrast(level);
    if (norm === "off") return 0;
    if (norm === "AA") return 4.5;
    if (norm === "AAA" || norm === null) return 7;
    return norm;
  }

  function normalizeContrast(raw) {
    if (raw === "off" || raw === "aa" || raw === "aaa") return raw;
    if (raw === true) return "aa";
    if (raw === false) return "off";
    return "aa";
  }

  function normalizeExcludes(rawExcludes) {
    const items = Array.isArray(rawExcludes) ? rawExcludes : [];
    const out = [];
    const seen = new Set();
    for (const item of items) {
      if (typeof item !== "string") continue;
      const cleaned = item.trim().slice(0, MAX_EXCLUDE_LENGTH);
      if (!cleaned) continue;
      const collapsed = collapseStars(cleaned);
      if (INVALID_PATH_CHARS_RE.test(collapsed)) continue;
      const key = collapsed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(collapsed);
      if (out.length >= MAX_EXCLUDES_PER_SITE) break;
    }
    return out;
  }

  function normalizeSiteEntry(entry) {
    if (typeof entry === "string") {
      const normalized = normalizePatternString(entry);
<<<<<<< HEAD
      return normalized ? { pattern: normalized, tags: [], mode: "dynamic", detect: true, contrast: null, excludes: [] } : null;
=======
      return normalized ? { pattern: normalized, tags: [], mode: "dynamic", contrast: "aa", excludes: [] } : null;
>>>>>>> ce7813f (Your message here)
    }
    if (entry && typeof entry === "object" && typeof entry.pattern === "string") {
      const normalized = normalizePatternString(entry.pattern);
      if (!normalized) return null;
      return {
        pattern: normalized,
        tags: normalizeTags(entry.tags),
        mode: normalizeMode(entry.mode),
<<<<<<< HEAD
        detect: normalizeDetect(entry.detect),
        contrast: normalizeSiteContrast(entry.contrast),
=======
        contrast: normalizeContrast(entry.contrast),
>>>>>>> ce7813f (Your message here)
        excludes: normalizeExcludes(entry.excludes),
      };
    }
    return null;
  }

  function normalizeSites(rawSites) {
    if (!Array.isArray(rawSites)) return [];
    const byPattern = new Map();
    for (const entry of rawSites) {
      const normalized = normalizeSiteEntry(entry);
      if (!normalized) continue;
      const existing = byPattern.get(normalized.pattern);
      if (existing) {
        existing.tags = normalizeTags([...existing.tags, ...normalized.tags]);
<<<<<<< HEAD
        if (normalized.mode !== "dynamic") existing.mode = normalized.mode;
        existing.detect = existing.detect && normalized.detect;
        if (normalized.contrast !== null) existing.contrast = normalized.contrast;
=======
        if (normalized.mode === "invert") existing.mode = "invert";
        if (normalized.contrast === "aaa") existing.contrast = "aaa";
        else if (normalized.contrast === "aa" && existing.contrast === "off") existing.contrast = "aa";
>>>>>>> ce7813f (Your message here)
        existing.excludes = normalizeExcludes([...existing.excludes, ...normalized.excludes]);
      } else {
        byPattern.set(normalized.pattern, normalized);
      }
    }
    return Array.from(byPattern.values());
  }

  function matchHost(patternHost, targetHost) {
    if (patternHost === targetHost) return true;
    if (!patternHost.includes("*")) return false;

    if (patternHost.startsWith("*.") && !patternHost.slice(2).includes("*")) {
      const base = patternHost.slice(2);
      return targetHost === base || targetHost.endsWith("." + base);
    }

    const pLabels = patternHost.split(".");
    const tLabels = targetHost.split(".");
    let pi = 0;
    let ti = 0;
    let starIdx = -1;
    let matchIdx = 0;

    while (ti < tLabels.length) {
      if (pi < pLabels.length && pLabels[pi] === "*") {
        starIdx = pi;
        matchIdx = ti;
        pi++;
      } else if (pi < pLabels.length && globMatch(pLabels[pi], tLabels[ti])) {
        pi++;
        ti++;
      } else if (starIdx !== -1) {
        pi = starIdx + 1;
        matchIdx++;
        ti = matchIdx;
      } else {
        return false;
      }
    }

    while (pi < pLabels.length && pLabels[pi] === "*") {
      pi++;
    }
    return pi === pLabels.length;
  }

  function matchPath(patternPath, targetPath) {
    if (!patternPath) return true;
    if (patternPath.includes("*")) {
      return globMatch(patternPath, targetPath);
    }
    const prefix = patternPath.endsWith("/") ? patternPath.slice(0, -1) : patternPath;
    return targetPath === prefix || targetPath.startsWith(prefix + "/");
  }

  function safeDecodeQueryComponent(str) {
    const plusDecoded = str.replace(/\+/g, " ");
    try {
      return decodeURIComponent(plusDecoded);
    } catch {
      return plusDecoded;
    }
  }

  function matchQuery(patternQuery, targetUrl) {
    if (!patternQuery) return true;
    const rawBody = patternQuery.slice(1);
    if (!rawBody) return true;

    const rawParts = rawBody.split("&").filter(Boolean);
    for (const part of rawParts) {
      const eqIdx = part.indexOf("=");
      if (eqIdx === -1) {
        const keyPat = safeDecodeQueryComponent(part);
        if (keyPat.includes("*")) {
          let matchedKey = false;
          for (const k of targetUrl.searchParams.keys()) {
            if (globMatch(keyPat, k)) {
              matchedKey = true;
              break;
            }
          }
          if (!matchedKey) return false;
        } else if (!targetUrl.searchParams.has(keyPat)) {
          return false;
        }
      } else {
        const keyPat = safeDecodeQueryComponent(part.slice(0, eqIdx));
        const valPat = safeDecodeQueryComponent(part.slice(eqIdx + 1));
        if (keyPat.includes("*") || valPat.includes("*")) {
          let matchedPair = false;
          for (const [k, v] of targetUrl.searchParams.entries()) {
            const keyOk = keyPat.includes("*") ? globMatch(keyPat, k) : k === keyPat;
            const valOk = valPat.includes("*") ? globMatch(valPat, v) : v === valPat;
            if (keyOk && valOk) {
              matchedPair = true;
              break;
            }
          }
          if (!matchedPair) return false;
        } else if (!targetUrl.searchParams.getAll(keyPat).includes(valPat)) {
          return false;
        }
      }
    }
    return true;
  }

  function matchHash(patternHash, targetHash) {
    if (!patternHash) return true;
    if (patternHash.includes("*")) {
      return globMatch(patternHash, targetHash);
    }
    const prefix = patternHash.endsWith("/") ? patternHash.slice(0, -1) : patternHash;
    return targetHash === prefix || targetHash.startsWith(prefix + "/");
  }

  function isUrlExcluded(excludes, url) {
    if (!excludes || !excludes.length) return false;
    for (const ex of excludes) {
      if (ex.startsWith("?")) {
        if (matchQuery(ex, url)) return true;
      } else if (ex.startsWith("#")) {
        if (matchHash(ex, url.hash)) return true;
      } else if (!ex.startsWith("/")) {
        const hostPat = ex.toLowerCase();
        if (matchHost(hostPat, url.hostname.toLowerCase())) return true;
      } else {
        if (matchPath(ex, url.pathname)) return true;
      }
    }
    return false;
  }

  function matchesSitePattern(patternInput, targetUrlStr, excludes) {
    if (typeof targetUrlStr !== "string") return false;
    let url;
    try {
      url = new URL(targetUrlStr);
    } catch {
      return false;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;

    const parsed =
      typeof patternInput === "string"
        ? parseSitePattern(patternInput)
        : patternInput && patternInput.ok
          ? patternInput
          : null;
    if (!parsed || !parsed.ok) return false;

    if (parsed.scheme !== "*:" && parsed.scheme !== url.protocol) return false;
    if (!matchHost(parsed.host, url.hostname.toLowerCase())) return false;
    if (parsed.port) {
      const effectiveTargetPort = url.port || (url.protocol === "https:" ? "443" : "80");
      if (parsed.port !== effectiveTargetPort) return false;
    }
    if (!matchPath(parsed.path, url.pathname)) return false;
    if (!matchQuery(parsed.query, url)) return false;
    if (!matchHash(parsed.hash, url.hash)) return false;

    if (excludes && isUrlExcluded(excludes, url)) return false;

    return true;
  }

  function matchesSiteEntry(site, targetUrlStr) {
    if (!site || typeof site.pattern !== "string") return false;
    return matchesSitePattern(site.pattern, targetUrlStr, site.excludes);
  }

  function findMatchingSites(rawSites, targetUrlStr) {
    const sites = normalizeSites(rawSites);
    return sites.filter((site) => matchesSiteEntry(site, targetUrlStr));
  }

  function isUrlMatched(rawSites, targetUrlStr) {
    return findMatchingSites(rawSites, targetUrlStr).length > 0;
  }

  /** Most specific matching site entry (longest pattern without wildcards), or null. */
  function resolveSiteEntry(rawSites, targetUrlStr) {
    const matched = findMatchingSites(rawSites, targetUrlStr);
    if (!matched.length) return null;
    let best = matched[0];
    for (let i = 1; i < matched.length; i++) {
      const curScore = matched[i].pattern.replace(/\*/g, "").length;
      const bestScore = best.pattern.replace(/\*/g, "").length;
      if (curScore > bestScore) best = matched[i];
    }
    return best;
  }

  function resolveSiteMode(rawSites, targetUrlStr) {
    const best = resolveSiteEntry(rawSites, targetUrlStr);
    return best ? best.mode : null;
  }

  /** { mode, detect, contrast } for the most specific matching site, or null. */
  function resolveSiteSettings(rawSites, targetUrlStr) {
    const best = resolveSiteEntry(rawSites, targetUrlStr);
    return best ? { mode: best.mode, detect: best.detect, contrast: best.contrast } : null;
  }

  /** Sets `detect` on every site entry matching the URL (no-op when none match). */
  function setSiteDetectForUrl(rawSites, targetUrlStr, detect) {
    const normalized = normalizeSites(rawSites);
    if (!isHttpUrl(targetUrlStr)) return normalized;
    const matchedPatterns = new Set(findMatchingSites(normalized, targetUrlStr).map((s) => s.pattern));
    return normalized.map((s) => (matchedPatterns.has(s.pattern) ? { ...s, detect: normalizeDetect(detect) } : s));
  }

  /** Sets per-site `contrast` (null = inherit global) on every site entry matching the URL. */
  function setSiteContrastForUrl(rawSites, targetUrlStr, contrast) {
    const normalized = normalizeSites(rawSites);
    if (!isHttpUrl(targetUrlStr)) return normalized;
    const nextContrast = normalizeSiteContrast(contrast);
    const matchedPatterns = new Set(findMatchingSites(normalized, targetUrlStr).map((s) => s.pattern));
    return normalized.map((s) => (matchedPatterns.has(s.pattern) ? { ...s, contrast: nextContrast } : s));
  }

  function resolveSiteContrast(rawSites, targetUrlStr) {
    const matched = findMatchingSites(rawSites, targetUrlStr);
    if (!matched.length) return null;
    let best = matched[0];
    for (let i = 1; i < matched.length; i++) {
      const curScore = matched[i].pattern.replace(/\*/g, "").length;
      const bestScore = best.pattern.replace(/\*/g, "").length;
      if (curScore > bestScore) best = matched[i];
    }
    return best.contrast;
  }

  function toggleSiteForUrl(rawSites, targetUrlStr, defaultMode = "dynamic") {
    const normalized = normalizeSites(rawSites);
    if (!isHttpUrl(targetUrlStr)) return normalized;
    const matched = findMatchingSites(normalized, targetUrlStr);
    if (matched.length > 0) {
      const matchedPatterns = new Set(matched.map((s) => s.pattern));
      return normalized.filter((s) => !matchedPatterns.has(s.pattern));
    }
    const origin = new URL(targetUrlStr).origin;
<<<<<<< HEAD
    return [...normalized, { pattern: origin, tags: [], mode: normalizeMode(defaultMode), detect: true, contrast: null, excludes: [] }];
=======
    return [...normalized, { pattern: origin, tags: [], mode: normalizeMode(defaultMode), contrast: "aa", excludes: [] }];
>>>>>>> ce7813f (Your message here)
  }

  function setSiteModeForUrl(rawSites, targetUrlStr, mode) {
    const normalized = normalizeSites(rawSites);
    if (!isHttpUrl(targetUrlStr)) return normalized;
    const nextMode = normalizeMode(mode);
    const matched = findMatchingSites(normalized, targetUrlStr);
    if (matched.length > 0) {
      const matchedPatterns = new Set(matched.map((s) => s.pattern));
      return normalized.map((s) =>
        matchedPatterns.has(s.pattern) ? { ...s, mode: nextMode } : s
      );
    }
    const origin = new URL(targetUrlStr).origin;
<<<<<<< HEAD
    return [...normalized, { pattern: origin, tags: [], mode: nextMode, detect: true, contrast: null, excludes: [] }];
=======
    return [...normalized, { pattern: origin, tags: [], mode: nextMode, contrast: "aa", excludes: [] }];
  }

  function setSiteContrastForUrl(rawSites, targetUrlStr, contrast) {
    const normalized = normalizeSites(rawSites);
    if (!isHttpUrl(targetUrlStr)) return normalized;
    const nextContrast = normalizeContrast(contrast);
    const matched = findMatchingSites(normalized, targetUrlStr);
    if (matched.length > 0) {
      const matchedPatterns = new Set(matched.map((s) => s.pattern));
      return normalized.map((s) =>
        matchedPatterns.has(s.pattern) ? { ...s, contrast: nextContrast } : s
      );
    }
    return normalized;
>>>>>>> ce7813f (Your message here)
  }

  function toChromeMatchHost(host) {
    if (!host.includes("*")) {
      return { chromeHost: host, exactHost: true };
    }
    if (host.startsWith("*.") && !host.slice(2).includes("*")) {
      return { chromeHost: host, exactHost: true };
    }
    const labels = host.split(".");
    let lastWildcardIdx = -1;
    for (let i = 0; i < labels.length; i++) {
      if (labels[i].includes("*")) lastWildcardIdx = i;
    }
    const concreteSuffix = labels.slice(lastWildcardIdx + 1).join(".");
    return { chromeHost: `*.${concreteSuffix}`, exactHost: false };
  }

  function buildRegistrationPlan(rawSites) {
    const sites = normalizeSites(rawSites);
    const preloadSet = new Set();
    const conditionalSet = new Set();

    for (const site of sites) {
      const parsed = parseSitePattern(site.pattern);
      if (!parsed.ok) continue;

      const chromeScheme = parsed.scheme === "*:" ? "*" : parsed.scheme.slice(0, -1);
      const { chromeHost, exactHost } = toChromeMatchHost(parsed.host);
      const hasExcludes = Array.isArray(site.excludes) && site.excludes.length > 0;
      const isIpv6Host = parsed.host.startsWith("[");
      // Skip dark preload shield for excluded paths, Light mode, or patterns Chrome cannot match exactly
      const canPreloadDirectly =
        exactHost && !isIpv6Host && !parsed.port && !parsed.query && !parsed.hash && !hasExcludes && site.mode !== "light";

      if (canPreloadDirectly) {
        if (!parsed.path) {
          preloadSet.add(`${chromeScheme}://${chromeHost}/*`);
        } else if (parsed.path.includes("*")) {
          preloadSet.add(`${chromeScheme}://${chromeHost}${parsed.path}`);
          if (!parsed.path.endsWith("*")) {
            preloadSet.add(`${chromeScheme}://${chromeHost}${parsed.path}?*`);
          }
        } else {
          const prefix = parsed.path.endsWith("/") ? parsed.path.slice(0, -1) : parsed.path;
          preloadSet.add(`${chromeScheme}://${chromeHost}${prefix}`);
          preloadSet.add(`${chromeScheme}://${chromeHost}${prefix}?*`);
          preloadSet.add(`${chromeScheme}://${chromeHost}${prefix}/*`);
        }
      } else {
        conditionalSet.add(`${chromeScheme}://${chromeHost}/*`);
      }
    }

    return {
      preloadMatches: Array.from(preloadSet),
      conditionalMatches: Array.from(conditionalSet),
    };
  }

  function toggleSubdomainWildcard(patternStr) {
    const parsed = parseSitePattern(patternStr);
    if (!parsed.ok) return patternStr;
    if (parsed.host === "localhost" || parsed.host.startsWith("[") || isValidIpv4(parsed.host)) {
      return parsed.normalized;
    }

    let nextHost;
    if (parsed.host.startsWith("*.")) {
      nextHost = parsed.host.slice(2);
    } else {
      const labels = parsed.host.split(".");
      const lastTwo = labels.slice(-2).join(".");
      const isMultiPartSuffix = MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo);
      const apexLabelCount = isMultiPartSuffix ? 3 : 2;
      if (labels.length <= apexLabelCount) {
        nextHost = `*.${parsed.host}`;
      } else {
        nextHost = `*.${labels.slice(1).join(".")}`;
      }
    }

    return formatNormalized({ ...parsed, host: nextHost });
  }

  return {
    isHttpUrl,
    parseSitePattern,
    normalizePatternString,
    normalizeTags,
    normalizeMode,
<<<<<<< HEAD
    normalizeDetect,
    normalizeSiteContrast,
    resolveContrastLevel,
    contrastLevelToRatio,
=======
    normalizeContrast,
>>>>>>> ce7813f (Your message here)
    normalizeExcludes,
    normalizeSiteEntry,
    normalizeSites,
    matchesSitePattern,
    matchesSiteEntry,
    findMatchingSites,
    isUrlMatched,
    resolveSiteEntry,
    resolveSiteMode,
<<<<<<< HEAD
    resolveSiteSettings,
    toggleSiteForUrl,
    setSiteModeForUrl,
    setSiteDetectForUrl,
=======
    resolveSiteContrast,
    toggleSiteForUrl,
    setSiteModeForUrl,
>>>>>>> ce7813f (Your message here)
    setSiteContrastForUrl,
    buildRegistrationPlan,
    toggleSubdomainWildcard,
  };
});