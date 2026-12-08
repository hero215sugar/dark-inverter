// background.js — MV3 service worker managing dynamic document_start registrations, CORS CSS fetching, tab syncing, badge state, and element picker messages.
importScripts("site-matcher.js");

const matcher = globalThis.DarkInverterMatcher;

const PRELOAD_SCRIPT_ID = "dark-inverter-preload";
const CONDITIONAL_SCRIPT_ID = "dark-inverter-conditional";
// MAIN-world notifier for CSSOM / adopted-stylesheet / shadow-root changes (see page-hook.js)
const PAGE_HOOK_SCRIPT_ID = "dark-inverter-page-hook";
const PAGE_HOOK_FILE = "page-hook.js";
const BADGE_COLOR = "#4a90d9";
const CONTENT_JS_FILES = [
  "site-matcher.js",
  "site-fixes.js",
  "color-engine.js",
  "dom-processor.js",
  "dynamic-engine.js",
  "icon-classifier.js",
  "content.js",
];

const MAX_CSS_CACHE_ENTRIES = 40;
const MAX_CSS_BYTES = 1_500_000;
const CSS_FETCH_TIMEOUT_MS = 5000;

const cssCache = new Map();

// Smart icon inversion: small images are fetched (no cookies) only so the content script can sample
// their pixels; bytes are never injected into the page.
const MAX_IMAGE_BYTES = 512_000;
const IMAGE_FETCH_TIMEOUT_MS = 5000;
const IMAGE_TYPES = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp",
  "image/x-icon", "image/vnd.microsoft.icon", "image/svg+xml",
]);
let registrationQueue = Promise.resolve();

async function unregisterExistingIds(ids) {
  let existingIds = ids;
  if (typeof chrome.scripting.getRegisteredContentScripts === "function") {
    try {
      const existing = await chrome.scripting.getRegisteredContentScripts({ ids });
      existingIds = existing.map((s) => s.id);
    } catch {
      existingIds = ids;
    }
  }
  if (!existingIds.length) return;
  try {
    await chrome.scripting.unregisterContentScripts({ ids: existingIds });
  } catch {
    for (const id of existingIds) {
      try {
        await chrome.scripting.unregisterContentScripts({ ids: [id] });
      } catch {
        // Already unregistered
      }
    }
  }
}

async function registerScriptResilient(scriptSpec) {
  try {
    await chrome.scripting.registerContentScripts([scriptSpec]);
    return;
  } catch (batchErr) {
    const validMatches = [];
    for (const pattern of scriptSpec.matches) {
      const probeId = `${scriptSpec.id}-probe`;
      try {
        await chrome.scripting.registerContentScripts([
          { ...scriptSpec, id: probeId, matches: [pattern], persistAcrossSessions: false },
        ]);
        validMatches.push(pattern);
      } catch {
        console.warn("[Dark Inverter] Skipping un-registrable match pattern:", pattern);
      } finally {
        try {
          await chrome.scripting.unregisterContentScripts({ ids: [probeId] });
        } catch {
          // Already unregistered or registration failed
        }
      }
    }
    if (validMatches.length > 0) {
      await chrome.scripting.registerContentScripts([
        { ...scriptSpec, matches: validMatches },
      ]);
    } else {
      console.warn("[Dark Inverter] Failed to register content script:", batchErr);
    }
  }
}

async function syncContentScriptsNow() {
  try {
    const { darkSites = [] } = await chrome.storage.local.get("darkSites");
    const { preloadMatches, conditionalMatches } = matcher.buildRegistrationPlan(darkSites);

    await unregisterExistingIds([
      PRELOAD_SCRIPT_ID,
      CONDITIONAL_SCRIPT_ID,
      PAGE_HOOK_SCRIPT_ID,
      `${PRELOAD_SCRIPT_ID}-probe`,
      `${CONDITIONAL_SCRIPT_ID}-probe`,
      `${PAGE_HOOK_SCRIPT_ID}-probe`,
    ]);

    const toRegister = [];
    if (preloadMatches.length > 0) {
      toRegister.push({
        id: PRELOAD_SCRIPT_ID,
        matches: preloadMatches,
        css: ["dark-mode.css"],
        js: ["preload.js", ...CONTENT_JS_FILES],
        runAt: "document_start",
        allFrames: false,
        persistAcrossSessions: true,
      });
    }
    if (conditionalMatches.length > 0) {
      toRegister.push({
        id: CONDITIONAL_SCRIPT_ID,
        matches: conditionalMatches,
        css: ["dark-mode.css"],
        js: CONTENT_JS_FILES,
        runAt: "document_start",
        allFrames: false,
        persistAcrossSessions: true,
      });
    }
    const hookMatches = Array.from(new Set([...preloadMatches, ...conditionalMatches]));
    if (hookMatches.length > 0) {
      toRegister.push({
        id: PAGE_HOOK_SCRIPT_ID,
        matches: hookMatches,
        js: [PAGE_HOOK_FILE],
        world: "MAIN",
        runAt: "document_start",
        allFrames: false,
        persistAcrossSessions: true,
      });
    }

    if (toRegister.length > 0) {
      try {
        await chrome.scripting.registerContentScripts(toRegister);
      } catch {
        for (const spec of toRegister) {
          await registerScriptResilient(spec);
        }
      }
    }
  } catch (err) {
    console.warn("[Dark Inverter] Failed to sync dynamic content scripts:", err);
  }
}

function queueSyncContentScripts() {
  registrationQueue = registrationQueue.then(syncContentScriptsNow, syncContentScriptsNow);
  return registrationQueue;
}

function isPrivateOrLoopbackHost(hostname) {
  if (!hostname) return true;
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (!h) return true;
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h === "0.0.0.0" ||
    h === "::1" ||
    h === "::"
  ) {
    return true;
  }
  // IPv6 special-use / non-global ranges (loopback, unspecified, IPv4-mapped/compatible, link-local,
  // site-local, unique-local, multicast, NAT64 well-known, 6to4, discard)
  if (h.includes(":")) {
    if (/^(?:fe[89abcdef][0-9a-f]|f[cd][0-9a-f]{2}|ff[0-9a-f]{2}|::|64:ff9b:|2002:|100::)/i.test(h)) {
      return true;
    }
    return false;
  }
  // Single-label intranet/metadata hostnames (e.g. "metadata", "router", "intranet")
  if (!h.includes(".")) return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b, c] = [Number(ipv4[1]), Number(ipv4[2]), Number(ipv4[3])];
    if (a === 127 || a === 10 || a === 0 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

const MAX_FETCH_REDIRECTS = 5;

function cancelResponseBody(res) {
  try {
    if (res && res.body && typeof res.body.cancel === "function") {
      res.body.cancel().catch(() => {});
    }
  } catch {
    // Ignore
  }
}

/**
 * Fetches url with manual redirect handling so every redirect hop is verified against
 * isFetchTargetAllowed BEFORE the request is sent (prevents blind SSRF and status-code oracles).
 */
async function fetchWithSafeRedirects(url, tabUrl, controller, label) {
  let currentUrl = url;
  for (let hop = 0; hop <= MAX_FETCH_REDIRECTS; hop++) {
    if (!isFetchTargetAllowed(currentUrl, tabUrl)) {
      return { ok: false, error: hop === 0 ? `Blocked ${label} URL.` : `Blocked redirected ${label} URL.` };
    }
    const res = await fetch(currentUrl, {
      credentials: "omit",
      redirect: "manual",
      signal: controller ? controller.signal : undefined,
    });
    // Guard against environments/stubs that still report a redirected res.url
    if (res.url && !isFetchTargetAllowed(res.url, tabUrl)) {
      cancelResponseBody(res);
      return { ok: false, error: `Blocked redirected ${label} URL.` };
    }
    const status = res.status;
    if (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) {
      const location =
        res.headers && typeof res.headers.get === "function" ? res.headers.get("location") : null;
      cancelResponseBody(res);
      if (!location || hop === MAX_FETCH_REDIRECTS) {
        return { ok: false, error: `Blocked redirected ${label} URL.` };
      }
      try {
        currentUrl = new URL(location, currentUrl).href;
      } catch {
        return { ok: false, error: `Blocked redirected ${label} URL.` };
      }
      continue;
    }
    if (res.type === "opaqueredirect") {
      cancelResponseBody(res);
      return { ok: false, error: `Blocked redirected ${label} URL.` };
    }
    return { ok: true, res, finalUrl: res.url || currentUrl };
  }
  return { ok: false, error: `Too many redirects for ${label}.` };
}

function isFetchTargetAllowed(targetUrl, tabUrl) {
  let targetParsed, tabParsed;
  try {
    targetParsed = new URL(targetUrl);
    tabParsed = new URL(tabUrl);
  } catch {
    return false;
  }
  if (targetParsed.protocol !== "http:" && targetParsed.protocol !== "https:") return false;
  // Block public pages from probing loopback/private/link-local addresses (prevents SSRF / PNA bypass)
  if (isPrivateOrLoopbackHost(targetParsed.hostname) && !isPrivateOrLoopbackHost(tabParsed.hostname)) {
    return false;
  }
  return true;
}

async function readBoundedText(res, maxBytes, controller) {
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const decoder = typeof TextDecoder === "function" ? new TextDecoder("utf-8") : null;
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { reader.cancel(); } catch {}
        if (controller) controller.abort();
        return null;
      }
      chunks.push(decoder ? decoder.decode(value, { stream: true }) : String(value));
    }
    if (decoder) chunks.push(decoder.decode());
    return chunks.join("");
  }
  const text = await res.text();
  return text.length > maxBytes ? null : text;
}

async function readBoundedBytes(res, maxBytes, controller) {
  const reader = res.body && typeof res.body.getReader === "function" ? res.body.getReader() : null;
  if (!reader) {
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.byteLength > maxBytes ? null : buf;
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { reader.cancel(); } catch {}
      if (controller) controller.abort();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function bytesToBase64(bytes) {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

/** Same SSRF guards as fetchExternalStylesheet: http(s) only, no private/loopback targets before or
 *  after redirects, no cookies, image MIME allowlist, streamed size cap. */
async function fetchImageForClassification(url, tabUrl) {
  if (!isFetchTargetAllowed(url, tabUrl)) {
    return { ok: false, error: "Blocked image URL." };
  }
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS) : null;
  try {
    const fetched = await fetchWithSafeRedirects(url, tabUrl, controller, "image");
    if (!fetched.ok) return fetched;
    const { res } = fetched;
    if (!res.ok) {
      cancelResponseBody(res);
      return { ok: false, error: "Image fetch failed." };
    }
    const contentType = res.headers && typeof res.headers.get === "function"
      ? (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()
      : "";
    if (!IMAGE_TYPES.has(contentType)) {
      cancelResponseBody(res);
      return { ok: false, error: "Response is not a supported image." };
    }
    const contentLength = res.headers && typeof res.headers.get === "function"
      ? Number(res.headers.get("content-length") || "0")
      : 0;
    if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
      cancelResponseBody(res);
      return { ok: false, error: "Image exceeds size limit." };
    }
    const bytes = await readBoundedBytes(res, MAX_IMAGE_BYTES, controller);
    if (bytes === null) return { ok: false, error: "Image exceeds size limit." };
    return { ok: true, type: contentType, data: bytesToBase64(bytes) };
  } catch (err) {
    return { ok: false, error: err?.message || "Fetch failed." };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchExternalStylesheet(url, tabUrl) {
  if (!isFetchTargetAllowed(url, tabUrl)) {
    return { ok: false, error: "Blocked stylesheet URL." };
  }
  if (cssCache.has(url)) {
    const cached = cssCache.get(url);
    if (!isFetchTargetAllowed(cached.finalUrl, tabUrl)) {
      return { ok: false, error: "Blocked redirected stylesheet URL." };
    }
    cssCache.delete(url);
    cssCache.set(url, cached);
    return { ok: true, css: cached.css };
  }

  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), CSS_FETCH_TIMEOUT_MS) : null;
  try {
    const fetched = await fetchWithSafeRedirects(url, tabUrl, controller, "stylesheet");
    if (!fetched.ok) return fetched;
    const { res, finalUrl } = fetched;
    if (!res.ok) {
      cancelResponseBody(res);
      return { ok: false, error: "Stylesheet fetch failed." };
    }

    // Require text/css MIME type so HTML/JSON endpoints cannot be reflected into page DOM
    const contentType = res.headers && typeof res.headers.get === "function"
      ? (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()
      : "";
    if (contentType !== "text/css") {
      cancelResponseBody(res);
      return { ok: false, error: "Response is not text/css." };
    }

    const contentLength = res.headers && typeof res.headers.get === "function"
      ? Number(res.headers.get("content-length") || "0")
      : 0;
    if (Number.isFinite(contentLength) && contentLength > MAX_CSS_BYTES) {
      cancelResponseBody(res);
      return { ok: false, error: "Stylesheet exceeds size limit." };
    }

    const text = await readBoundedText(res, MAX_CSS_BYTES, controller);
    if (text === null) {
      return { ok: false, error: "Stylesheet exceeds size limit." };
    }
    // Never cache private/loopback stylesheet bodies under a shared URL key
    let finalIsPrivate = true;
    try {
      finalIsPrivate = isPrivateOrLoopbackHost(new URL(finalUrl).hostname);
    } catch {
      finalIsPrivate = true;
    }
    if (!finalIsPrivate) {
      if (cssCache.size >= MAX_CSS_CACHE_ENTRIES) {
        const oldestKey = cssCache.keys().next().value;
        cssCache.delete(oldestKey);
      }
      cssCache.set(url, { css: text, finalUrl });
    }
    return { ok: true, css: text };
  } catch (err) {
    return { ok: false, error: err?.message || "Fetch failed." };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function updateBadgeForTab(tab, cachedSites) {
  if (!tab?.id) return;
  try {
    if (!matcher.isHttpUrl(tab.url)) {
      await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
      return;
    }
    const sites =
      cachedSites !== undefined
        ? cachedSites
        : (await chrome.storage.local.get("darkSites")).darkSites || [];
    const active = matcher.isUrlMatched(sites, tab.url);
    await chrome.action.setBadgeText({ tabId: tab.id, text: active ? "ON" : "" });
    if (active) {
      await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: BADGE_COLOR });
    }
  } catch {
    // Tab closed
  }
}

async function syncTab(tab, cachedSites) {
  if (!tab?.id || !matcher.isHttpUrl(tab.url)) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "sync" });
  } catch {
    const sites =
      cachedSites !== undefined
        ? cachedSites
        : (await chrome.storage.local.get("darkSites")).darkSites || [];
    if (!matcher.isUrlMatched(sites, tab.url)) return;
    try {
      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ["dark-mode.css"],
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: CONTENT_JS_FILES,
      });
      await chrome.scripting
        .executeScript({ target: { tabId: tab.id }, files: [PAGE_HOOK_FILE], world: "MAIN" })
        .catch(() => {});
    } catch {
      // Restricted page or tab closed
    }
  }
}

async function syncAllTabs() {
  const { darkSites = [] } = await chrome.storage.local.get("darkSites");
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs.map(async (tab) => {
      await updateBadgeForTab(tab, darkSites);
      await syncTab(tab, darkSites);
    })
  );
}

async function toggleDarkForTab(tab) {
  if (!tab?.url || !matcher.isHttpUrl(tab.url)) return;
  const { darkSites = [] } = await chrome.storage.local.get("darkSites");
  const updated = matcher.toggleSiteForUrl(darkSites, tab.url);
  await chrome.storage.local.set({ darkSites: updated });
}

// v2.2: boolean `autoContrast` became `contrastLevel` ("off" | "AA" | "AAA", default "AAA")
async function migrateSettings() {
  try {
    const stored = await chrome.storage.local.get(["contrastLevel", "autoContrast"]);
    if (stored.contrastLevel === undefined) {
      await chrome.storage.local.set({ contrastLevel: matcher.resolveContrastLevel(stored) });
    }
    if (stored.autoContrast !== undefined) {
      await chrome.storage.local.remove("autoContrast");
    }
  } catch (err) {
    console.warn("[Dark Inverter] Settings migration failed:", err);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await migrateSettings();
  await queueSyncContentScripts();
  await syncAllTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  await queueSyncContentScripts();
  await syncAllTabs();
});

chrome.tabs.onUpdated.addListener(async (_tabId, changeInfo, tab) => {
  if (changeInfo.url && changeInfo.status !== "loading") {
    await syncTab(tab);
    await updateBadgeForTab(tab);
  } else if (changeInfo.status === "loading") {
    await updateBadgeForTab(tab);
  } else if (changeInfo.status === "complete") {
    await updateBadgeForTab(tab);
    await syncTab(tab);
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    await updateBadgeForTab(tab);
  } catch {
    // Tab closed
  }
});

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  if (!changes.darkSites && !changes.overrides && !changes.contrastLevel && !changes.smartIcons) return;
  if (changes.darkSites) {
    await queueSyncContentScripts();
  }
  await syncAllTabs();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-dark") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await toggleDarkForTab(tab);
});

function getValidatedTopFrameUrl(sender) {
  if (!sender || sender.frameId !== 0) return null;
  const tabUrl = sender.tab?.url;
  if (!matcher.isHttpUrl(tabUrl)) return null;
  if (sender.url) {
    if (!matcher.isHttpUrl(sender.url)) return null;
    try {
      if (new URL(sender.url).origin !== new URL(tabUrl).origin) return null;
    } catch {
      return null;
    }
    return sender.url;
  }
  return tabUrl;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "fetch-css") {
    const pageUrl = getValidatedTopFrameUrl(sender);
    if (!pageUrl) {
      sendResponse({ ok: false, error: "CSS fetch is only allowed from the top frame." });
      return false;
    }
    if (!matcher.isHttpUrl(msg.url)) {
      sendResponse({ ok: false, error: "Invalid CSS fetch URL." });
      return false;
    }
    (async () => {
      try {
        const { darkSites = [] } = await chrome.storage.local.get("darkSites");
        const siteMode = matcher.resolveSiteMode(darkSites, pageUrl);
        if (siteMode !== "dynamic" && siteMode !== "light") {
          sendResponse({ ok: false, error: "Dynamic mode is not enabled for this tab." });
          return;
        }
        const res = await fetchExternalStylesheet(msg.url, pageUrl);
        sendResponse(res);
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || "CSS fetch failed." });
      }
    })();
    return true;
  }

  if (msg?.type === "fetch-image") {
    const pageUrl = getValidatedTopFrameUrl(sender);
    if (!pageUrl) {
      sendResponse({ ok: false, error: "Image fetch is only allowed from the top frame." });
      return false;
    }
    if (!matcher.isHttpUrl(msg.url)) {
      sendResponse({ ok: false, error: "Invalid image fetch URL." });
      return false;
    }
    (async () => {
      try {
        const { darkSites = [], smartIcons } = await chrome.storage.local.get(["darkSites", "smartIcons"]);
        const siteMode = matcher.resolveSiteMode(darkSites, pageUrl);
        if ((siteMode !== "dynamic" && siteMode !== "light") || smartIcons === false) {
          sendResponse({ ok: false, error: "Smart icons are not enabled for this tab." });
          return;
        }
        sendResponse(await fetchImageForClassification(msg.url, pageUrl));
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || "Image fetch failed." });
      }
    })();
    return true;
  }

  if (msg?.type === "picked") {
    const tabUrl = getValidatedTopFrameUrl(sender);
    if (!tabUrl) {
      sendResponse({ ok: false, error: "Element picker only runs in the top frame." });
      return false;
    }
    const selector = typeof msg.selector === "string" ? msg.selector.trim() : "";
    if (!selector || selector.length > 512) {
      sendResponse({ ok: false, error: "Invalid selector." });
      return false;
    }
    const tag = typeof msg.tag === "string" ? msg.tag.slice(0, 32).toLowerCase() : "";
    const action = msg.action === "keep" || msg.action === "contrast" ? msg.action : "invert";
    const origin = new URL(tabUrl).origin;

    (async () => {
      try {
        let { overrides = {} } = await chrome.storage.local.get("overrides");
        if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
          overrides = {};
        }
        if (!Array.isArray(overrides[origin])) {
          overrides[origin] = [];
        }
        const existing = overrides[origin].find((o) => o && o.selector === selector);
        if (existing) {
          existing.action = action;
          existing.enabled = true;
          await chrome.storage.local.set({ overrides });
        } else {
          overrides[origin].push({ selector, tag, action, enabled: true });
          await chrome.storage.local.set({ overrides });
        }
        sendResponse({ ok: true, duplicate: Boolean(existing) });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || "Failed to save override." });
      }
    })();
    return true;
  }
});
