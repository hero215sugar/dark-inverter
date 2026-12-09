// content.js — Top-frame coordinator switching cleanly between Dynamic CSS Engine (default) and Invert Filter mode.
(function () {
  "use strict";

  if (window !== window.top) return;

  // An extension reload/update leaves the previous copy running, orphaned (chrome.runtime.id gone),
  // while background.js injects a fresh one (syncAllTabs). Two engines would transform the same inline
  // styles twice, so a newcomer first asks any orphan to tear itself down. DOM events cross isolated
  // worlds; a live instance (a duplicate injection) ignores the request and keeps the page.
  const TAKEOVER_EVENT = "dark-inverter-takeover";
  document.dispatchEvent(new CustomEvent(TAKEOVER_EVENT));

  if (window.__darkInverterContentLoaded) return;
  window.__darkInverterContentLoaded = true;

  const matcher = globalThis.DarkInverterMatcher;
  const dom = globalThis.DarkInverterDom;
  const colorEngine = globalThis.DarkInverterColor;
  const dynamicApi = globalThis.DarkInverterDynamic;
  const siteFixesApi = globalThis.DarkInverterSiteFixes;
  const iconsApi = globalThis.DarkInverterIcons;
  if (!matcher || !dom) {
    // Nothing below will ever clear the white-flash shield preload.js set
    document.documentElement.removeAttribute("data-dark-inverter-preload");
    return;
  }

  const NON_VISUAL_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "META", "LINK", "TITLE", "HEAD",
    "BR", "WBR", "HR", "COL", "COLGROUP", "PARAM", "SOURCE", "TRACK", "OPTION", "OPTGROUP",
  ]);

  const SKIP_SUBTREE_TAGS = new Set([
    ...NON_VISUAL_TAGS, "SVG", "MATH", "TEXTAREA", "CANVAS", "DI-EMOJI", "G-EMOJI",
  ]);

  const EMBEDDED_MEDIA_TAGS = new Set(["VIDEO", "IFRAME", "EMBED", "OBJECT"]);
  const EMBEDDED_MEDIA_SELECTOR = "video, iframe, embed, object";

  let currentMode = "off"; // "off" | "dynamic" | "invert"
  let currentOverrides = [];
  let contrastLevel = "AAA"; // "off" | "AA" | "AAA"
  let siteMode = "dynamic"; // stored site mode: "dynamic" | "invert" | "light"
  let siteDetect = true; // skip pages that already have the wanted theme
  let hintSelectors = []; // bundled per-site "page is dark" hints
  let currentSiteFixes = null; // merged site-fixes.js entries for this URL
  let smartIcons = true; // "Smart icon inversion" option
  let siteFixStyleEl = null;
  let invertSkipped = false;
  let themeObserver = null;
  let themeRecheckTimer = null;
  const THEME_ATTR_FILTER = [
    "class", "dark", "data-theme", "data-color-mode", "data-bs-theme", "data-mode", "data-color-scheme", "theme",
  ];
  let lastUrl = location.href;
  let syncSeq = 0;
  // Last few extension-side errors, reported by the diagnostic log.
  const diagNotes = [];
  function diagNote(text) {
    diagNotes.push(`${new Date().toISOString().slice(11, 19)} ${String(text).slice(0, 200)}`);
    if (diagNotes.length > 20) diagNotes.shift();
  }

  // Invert-mode state
  let observer = null;
  let bodyWaitObserver = null;
  let flushScheduled = false;
  let scanDepth = 0;
  const managedTextNodes = new Map();
  const pendingRoots = new Set();
  const observedShadowRoots = new Set();

  // Dynamic-mode state
  let dynamicObserver = null;
  let dynamicRefreshTimer = null;
  let dynamicStylesDirty = false;
  const dynamicPendingRoots = new Set();
  const dynamicDirtyShadowRoots = new Set();
  const dynamicObservedRoots = new Set(); // document element + shadow roots watched by dynamicObserver
  const DYNAMIC_OBSERVER_OPTIONS = {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "style", "hidden", "open", "src", "fill", "stroke", "stop-color", "flood-color"],
  };
  // Attribute/text churn (hover classes, clocks, carousels) is rate limited: after this many
  // re-check batches inside the window, attribute changes are ignored until it ends, then one
  // full re-check runs to catch up.
  const ATTR_BURST_LIMIT = 50;
  const ATTR_BURST_WINDOW_MS = 10000;
  let attrBurstStart = 0;
  let attrBurstCount = 0;
  let attrPausedUntil = 0;
  let attrResumeTimer = null;
  // CSSOM changes (CSS-in-JS insertRule, adopted stylesheets) produce no DOM mutations. page-hook.js
  // (MAIN world) signals them; a slow poll is the fallback when the hook is unavailable.
  const PAGE_SHEETS_EVENT = "dark-inverter:sheets";
  const PAGE_SHADOW_EVENT = "dark-inverter:shadow";
  const SHEET_POLL_MS = 1500;
  // With page-hook.js confirmed, the poll only backs up what it cannot see (direct rule.style edits),
  // so it runs far less often: it re-hashes every adopted sheet in every tracked shadow root.
  const SHEET_POLL_HOOKED_MS = 10000;
  const PAGE_HOOK_PING_EVENT = "dark-inverter:ping";
  const PAGE_HOOK_PONG_EVENT = "dark-inverter:pong";
  let sheetCheckTimer = null;
  let sheetPollTimer = null;
  let pageHookConfirmed = false;
  const dynamicEngine =
    colorEngine && dynamicApi
      ? dynamicApi.createDynamicEngine({
          doc: document,
          win: window,
          colorEngine,
          domProcessor: dom,
          getComputedStyleFn: (el) => getComputedStyle(el),
          fetchCss: (url) =>
            new Promise((resolve) => {
              try {
                chrome.runtime.sendMessage({ type: "fetch-css", url }, (res) => {
                  if (chrome.runtime.lastError) resolve({ ok: false });
                  else resolve(res || { ok: false });
                });
              } catch {
                resolve({ ok: false });
              }
            }),
        })
      : null;

  const iconClassifier =
    iconsApi && dynamicEngine && colorEngine
      ? iconsApi.createIconClassifier({
          doc: document,
          getCS: (el) => getComputedStyle(el),
          parseColor: colorEngine.parseColor,
          isProtected: (el) => dynamicEngine.isProtectedElement(el),
          fetchImage: (url) =>
            new Promise((resolve) => {
              try {
                chrome.runtime.sendMessage({ type: "fetch-image", url }, (res) => {
                  if (chrome.runtime.lastError) resolve({ ok: false });
                  else resolve(res || { ok: false });
                });
              } catch {
                resolve({ ok: false });
              }
            }),
        })
      : null;

  /** Keeps the icon classifier in step with the mode/theme/option, then queues root (if any). */
  function syncIcons(root) {
    if (!iconClassifier) return;
    iconClassifier.setState({
      enabled: currentMode === "dynamic" && smartIcons,
      theme: dynamicEngine ? dynamicEngine.getTargetTheme() : "skip",
    });
    if (root) iconClassifier.scan(root);
  }

  function rescanDynamicDocument() {
    // Update classifier state (enabled/theme) BEFORE scanning shadow roots so queued shadow scans are not cleared
    syncIcons(document.body);
    scanDynamicShadowRoots(document.body);
  }

  // Dynamic-mode element override style. Invert mode's override rules live in dark-mode.css
  // (scoped to html[data-dark-inverter="on"]), so these rules are scoped to Dynamic mode only.
  // A Dynamic override inverts the picked element (useful for canvas, logos, sprite icons);
  // raster media inside it are counter-inverted back so photos and video keep their real colors.
  const OVERRIDE_MEDIA = "img, video, canvas, iframe, embed, object, picture, svg image";
  let overrideStyleEl = null;

  function buildOverrideCss() {
	const scope = ':is(html[data-dark-inverter-dynamic="dark"], html[data-dark-inverter-dynamic="light"])';
	return [
	  `${scope} [data-dark-inverter-override="invert"] { filter: invert(1) hue-rotate(180deg) !important; }`,
	].join("\n");
  }

  function ensureOverrideStyle() {
    if (overrideStyleEl && overrideStyleEl.isConnected) return;
    // document.head can still be null at document_start — fall back to <html>
    const container = document.head || document.documentElement;
    if (!container) return;
    if (!overrideStyleEl) {
      overrideStyleEl = document.createElement("style");
      overrideStyleEl.setAttribute("data-dark-inverter-override-style", "1");
      overrideStyleEl.textContent = buildOverrideCss();
    }
    container.appendChild(overrideStyleEl);
  }

  /** Site-fix CSS (Dynamic invert targets, Invert-mode counter-inversion exemptions), scoped per mode. */
  function ensureSiteFixStyle() {
    const css = siteFixesApi && currentSiteFixes ? siteFixesApi.buildSiteFixCss(currentSiteFixes) : "";
    if (!css) {
      removeSiteFixStyle();
      return;
    }
    const container = document.head || document.documentElement;
    if (!container) return;
    if (!siteFixStyleEl) {
      siteFixStyleEl = document.createElement("style");
      siteFixStyleEl.setAttribute("data-dark-inverter-fixes", "1");
    }
    if (siteFixStyleEl.textContent !== css) siteFixStyleEl.textContent = css;
    if (!siteFixStyleEl.isConnected) container.appendChild(siteFixStyleEl);
  }

  function removeSiteFixStyle() {
    if (siteFixStyleEl) {
      siteFixStyleEl.remove();
      siteFixStyleEl = null;
    }
  }

  function removeOverrideStyle() {
    if (overrideStyleEl) {
      overrideStyleEl.remove();
      overrideStyleEl = null;
    }
  }

  function clearPreloadShield() {
    document.documentElement.removeAttribute("data-dark-inverter-preload");
  }

  function getComputedDisplay(el) {
    try {
      return getComputedStyle(el).display;
    } catch {
      return "";
    }
  }

  function getShadowRoot(el) {
    try {
      if (
        typeof chrome !== "undefined" &&
        chrome.dom &&
        typeof chrome.dom.openOrClosedShadowRoot === "function"
      ) {
        return chrome.dom.openOrClosedShadowRoot(el);
      }
    } catch {
      // Fall back to open shadowRoot
    }
    return el.shadowRoot || null;
  }

  function injectShadowStyle(shadowRoot) {
    if (!shadowRoot) return;
    if (shadowRoot.querySelector('style[data-dark-inverter-shadow="1"]')) return;
    const style = document.createElement("style");
    style.setAttribute("data-dark-inverter-shadow", "1");
    style.textContent = dom.buildShadowStyleCSS();
    shadowRoot.appendChild(style);
  }

  function removeShadowStyle(shadowRoot) {
    if (!shadowRoot) return;
    shadowRoot.querySelectorAll('style[data-dark-inverter-shadow="1"]').forEach((s) => s.remove());
    shadowRoot.querySelectorAll("[data-dark-inverter-bg]").forEach((el) => {
      el.removeAttribute("data-dark-inverter-bg");
    });
  }

  function observeRoot(root) {
    if (!observer || !root) return;
    observer.observe(root, { childList: true, subtree: true, characterData: true });
  }

  function getParentCrossingShadow(node) {
    if (node.parentElement) return node.parentElement;
    if (typeof node.getRootNode === "function") {
      const root = node.getRootNode();
      if (root && root.host) return root.host;
    }
    return null;
  }

  function collectBgAncestorsOfMedia(el, outSet) {
    let cur = getParentCrossingShadow(el);
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (cur.hasAttribute("data-dark-inverter-bg")) {
        outSet.add(cur);
      }
      cur = getParentCrossingShadow(cur);
    }
  }

  function scanSubtree(root) {
    if (currentMode !== "invert" || invertSkipped || !root) return;
    if (root.nodeType === Node.ELEMENT_NODE && SKIP_SUBTREE_TAGS.has(root.tagName.toUpperCase())) return;

    const isTopLevel = scanDepth === 0;
    const hadPending = isTopLevel && observer ? observer.takeRecords() : [];
    scanDepth++;

    try {
      const elementsToMarkBg = [];
      const elementsToUnmarkBg = new Set();
      const textNodesToWrap = [];
      const shadowRootsFound = [];

      const visitElement = (el) => {
        if (NON_VISUAL_TAGS.has(el.tagName)) return;
        if (EMBEDDED_MEDIA_TAGS.has(el.tagName)) {
          collectBgAncestorsOfMedia(el, elementsToUnmarkBg);
        }
        const sr = getShadowRoot(el);
        if (sr) shadowRootsFound.push(sr);

        if (el.tagName !== "HTML" && el.tagName !== "BODY") {
          let bg = "";
          try {
            bg = getComputedStyle(el).backgroundImage;
          } catch {
            bg = "";
          }
          if (dom.shouldMarkBackgroundElement(el, bg)) {
            if (!el.hasAttribute("data-dark-inverter-bg")) elementsToMarkBg.push(el);
          } else if (el.hasAttribute("data-dark-inverter-bg")) {
            elementsToUnmarkBg.add(el);
          }
        }
      };

      const visitText = (textNode) => {
        if (managedTextNodes.has(textNode) || dom.isCompanionTextNode(textNode)) return;
        if (!dom.containsColorEmoji(textNode.data)) return;
        const parent = textNode.parentElement;
        if (dom.shouldSkipEmojiParent(parent, getComputedDisplay)) return;
        textNodesToWrap.push(textNode);
      };

      if (root.nodeType === Node.ELEMENT_NODE) visitElement(root);
      else if (root.nodeType === Node.TEXT_NODE) visitText(root);

      if (root.nodeType === Node.ELEMENT_NODE || root.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
        const walker = document.createTreeWalker(
          root,
          NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
          {
            acceptNode(node) {
              if (node.nodeType === Node.ELEMENT_NODE && SKIP_SUBTREE_TAGS.has(node.tagName.toUpperCase())) {
                return NodeFilter.FILTER_REJECT;
              }
              return NodeFilter.FILTER_ACCEPT;
            },
          }
        );
        let current;
        while ((current = walker.nextNode()) !== null) {
          if (current.nodeType === Node.ELEMENT_NODE) visitElement(current);
          else if (current.nodeType === Node.TEXT_NODE) visitText(current);
        }
      }

      for (const el of elementsToUnmarkBg) el.removeAttribute("data-dark-inverter-bg");
      for (const el of elementsToMarkBg) {
        if (!elementsToUnmarkBg.has(el)) el.setAttribute("data-dark-inverter-bg", "1");
      }
      for (const tn of textNodesToWrap) {
        const parent = tn.parentElement;
        if (
          !parent ||
          (typeof parent.closest === "function" &&
            parent.closest(dom.SKIP_EMOJI_ANCESTOR_SELECTOR))
        ) {
          continue;
        }
        dom.wrapEmojisInTextNode(tn, managedTextNodes, document);
      }

      if (observer) observer.takeRecords();

      for (const sr of shadowRootsFound) {
        const host = sr.host;
        if (host && sr.querySelector(EMBEDDED_MEDIA_SELECTOR)) {
          if (host.hasAttribute("data-dark-inverter-bg")) {
            host.removeAttribute("data-dark-inverter-bg");
          }
          const hostAncestors = new Set();
          collectBgAncestorsOfMedia(host, hostAncestors);
          for (const anc of hostAncestors) anc.removeAttribute("data-dark-inverter-bg");
        }

        const hostInsideCounterInverted =
          host &&
          typeof host.closest === "function" &&
          host.closest(dom.COUNTER_INVERTED_ANCESTOR_SELECTOR);

        if (!hostInsideCounterInverted) {
          injectShadowStyle(sr);
          if (!observedShadowRoots.has(sr)) {
            observedShadowRoots.add(sr);
            observeRoot(sr);
          }
          if (observer) observer.takeRecords();
          scanSubtree(sr);
        } else {
          removeShadowStyle(sr);
          if (observer) observer.takeRecords();
        }
      }
    } finally {
      scanDepth--;
    }

    if (isTopLevel && hadPending.length) {
      handleMutations(hadPending);
    }
  }

  // Overrides picked inside web components are saved as "host >>> inner" (see site-matcher.js
  // splitDeepSelector). Page-level CSS cannot reach into a shadow root, so every root holding an
  // overridden element gets its own copy of the override rules.
  const overrideShadowRoots = new Map(); // ShadowRoot -> <style>

  /** Elements matched by an override selector, crossing open and closed shadow roots at each ">>>". */
  function queryOverrideTargets(selector) {
    const parts = matcher.splitDeepSelector ? matcher.splitDeepSelector(selector) : [selector];
    if (!parts) return [];
    let scopes = [document];
    for (let i = 0; i < parts.length; i++) {
      const found = [];
      for (const scope of scopes) {
        // Invalid selector: throws, caught by callers
        for (const el of scope.querySelectorAll(parts[i])) {
          if (i === parts.length - 1) {
            found.push(el);
          } else {
            const sr = getShadowRoot(el);
            if (sr) found.push(sr);
          }
        }
      }
      scopes = found;
      if (!scopes.length) break;
    }
    return scopes;
  }

  function buildShadowOverrideCss() {
    // Inside a shadow root the <html> mode attributes are out of reach, so rules are per mode and the
    // sheet only exists while that mode runs.
    if (currentMode === "dynamic") {
      return '[data-dark-inverter-override="invert"] { filter: invert(1) hue-rotate(180deg) !important; }';
    }
    return [
      '[data-dark-inverter-override="invert"] { filter: invert(100%) hue-rotate(180deg) !important; }',
      '[data-dark-inverter-override="none"] { filter: none !important; }',
      '[data-dark-inverter-override="contrast"] { filter: contrast(1.35) !important; }',
    ].join("\n");
  }

  function ensureShadowOverrideStyle(sr, css) {
    let style = overrideShadowRoots.get(sr);
    if (!style) {
      style = document.createElement("style");
      style.setAttribute("data-dark-inverter-override-style", "1");
      overrideShadowRoots.set(sr, style);
    }
    if (style.textContent !== css) style.textContent = css;
    if (!style.isConnected || style.parentNode !== sr) sr.appendChild(style);
  }

  /** Removes every override mark; keepShadowStyles leaves the per-root sheets for applyOverrides to reuse. */
  function clearOverrides(keepShadowStyles) {
    document.querySelectorAll("[data-dark-inverter-override]").forEach((el) => {
      el.removeAttribute("data-dark-inverter-override");
    });
    for (const [sr, style] of overrideShadowRoots) {
      try {
        sr.querySelectorAll("[data-dark-inverter-override]").forEach((el) => {
          el.removeAttribute("data-dark-inverter-override");
        });
      } catch {
        // Ignore detached roots
      }
      if (!keepShadowStyles) style.remove();
    }
    if (!keepShadowStyles) overrideShadowRoots.clear();
  }

  function applyOverrides() {
    // applyOverrides runs on mutations: re-adding the shadow-root sheets each time would itself mutate
    // those roots, so they are kept and only the ones no longer needed are pruned at the end.
    clearOverrides(true);
    const usedRoots = new Set();
    try {
      applyOverrideMarks(usedRoots);
    } finally {
      for (const [sr, style] of overrideShadowRoots) {
        if (usedRoots.has(sr)) continue;
        style.remove();
        overrideShadowRoots.delete(sr);
      }
    }
  }

  function applyOverrideMarks(usedRoots) {
    if (currentMode === "off" || !Array.isArray(currentOverrides) || currentOverrides.length === 0) {
      return;
    }
    if (currentMode === "dynamic" && dynamicEngine && dynamicEngine.getTargetTheme() === "skip") {
      return;
    }
    if (currentMode === "invert" && invertSkipped) {
      return;
    }
    if (currentMode === "dynamic") ensureOverrideStyle();
    const shadowCss = buildShadowOverrideCss();
    for (const o of currentOverrides) {
      if (!o || !o.enabled || typeof o.selector !== "string") continue;
      const action = o.action === "keep" || o.action === "contrast" ? o.action : "invert";
      try {
        queryOverrideTargets(o.selector).forEach((el) => {
          const root = el.getRootNode();
          if (root !== document && root && root.host) {
            ensureShadowOverrideStyle(root, shadowCss);
            usedRoots.add(root);
          }
          if (currentMode === "dynamic") {
            // Dynamic mode: "invert" filter-inverts, "keep" ("none") leaves untouched, "contrast" boosts text clarity
            const attrVal = action === "keep" ? "none" : action;
            el.setAttribute("data-dark-inverter-override", attrVal);
            return;
          }
          if (action === "keep") {
            // Invert mode: counter-invert so element preserves original colors
            el.setAttribute("data-dark-inverter-override", "invert");
            return;
          }
          if (action === "contrast") {
            el.setAttribute("data-dark-inverter-override", "contrast");
            return;
          }
          const tag = el.tagName.toUpperCase();
          const isAutoCounterInverted =
            dom.COUNTER_INVERTED_TAGS.has(tag) ||
            tag === "G-EMOJI" ||
            el.hasAttribute("data-dark-inverter-bg") ||
            (typeof el.matches === "function" && el.matches(dom.VIDEO_PLAYER_SELECTOR));
          // Invert mode: an element that is normally counter-inverted (media, bg-image, player) is
          // released back into the page inversion ("none"); any other element is counter-inverted
          // so it keeps its original colors ("invert"). See dark-mode.css override rules.
          el.setAttribute("data-dark-inverter-override", isAutoCounterInverted ? "none" : "invert");
        });
      } catch {
        // Ignore invalid CSS selector
      }
    }
  }

  function deduplicatePendingRoots(roots) {
    if (roots.length <= 1) return roots;
    const rootSet = new Set(roots);
    return roots.filter((node) => {
      let cur = node.parentNode;
      while (cur) {
        if (rootSet.has(cur)) return false;
        cur = cur.parentNode;
      }
      return true;
    });
  }

  function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    const run = () => {
      flushScheduled = false;
      if (currentMode !== "invert") {
        pendingRoots.clear();
        return;
      }
      const roots = deduplicatePendingRoots(Array.from(pendingRoots));
      pendingRoots.clear();
      for (const root of roots) {
        if (root.isConnected || root.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
          scanSubtree(root);
        }
      }
      if (currentOverrides.length > 0) applyOverrides();
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 16);
  }

  function sweepDisconnectedNodes() {
    if (managedTextNodes.size > 0) {
      for (const tn of Array.from(managedTextNodes.keys())) {
        if (!tn.isConnected) dom.cleanupOrphanedCompanions(tn, managedTextNodes);
      }
    }
    if (observedShadowRoots.size > 0) {
      for (const sr of Array.from(observedShadowRoots)) {
        if (!sr.host || !sr.host.isConnected) observedShadowRoots.delete(sr);
      }
    }
  }

  function handleMutations(mutations) {
    if (currentMode !== "invert") return;

    let needsRescan = false;
    let hadRemovedElement = false;
    const bgAncestorsToClear = new Set();

    for (const m of mutations) {
      if (m.type === "characterData") {
        if (managedTextNodes.has(m.target)) {
          dom.handleManagedTextMutation(m.target, managedTextNodes, document);
        } else if (m.target.nodeType === Node.TEXT_NODE && !dom.isCompanionTextNode(m.target)) {
          pendingRoots.add(m.target);
          needsRescan = true;
        }
      } else if (m.type === "childList") {
        for (const removed of m.removedNodes) {
          if (removed.nodeType === Node.TEXT_NODE) {
            dom.cleanupOrphanedCompanions(removed, managedTextNodes);
          } else if (removed.nodeType === Node.ELEMENT_NODE) {
            hadRemovedElement = true;
          }
        }
        for (const added of m.addedNodes) {
          if (added.nodeType === Node.ELEMENT_NODE) {
            if (added.tagName === "DI-EMOJI") continue;
            if (EMBEDDED_MEDIA_TAGS.has(added.tagName)) {
              collectBgAncestorsOfMedia(added, bgAncestorsToClear);
            }
            pendingRoots.add(added);
            needsRescan = true;
          } else if (added.nodeType === Node.TEXT_NODE && !dom.isCompanionTextNode(added)) {
            pendingRoots.add(added);
            needsRescan = true;
          }
        }
      }
    }

    for (const anc of bgAncestorsToClear) anc.removeAttribute("data-dark-inverter-bg");
    if (hadRemovedElement) sweepDisconnectedNodes();
    if (observer) observer.takeRecords();
    if (needsRescan) scheduleFlush();
  }

  function startInvertObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver(handleMutations);
    observeRoot(document.body);
  }

  function stopAllObservers() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (bodyWaitObserver) {
      bodyWaitObserver.disconnect();
      bodyWaitObserver = null;
    }
    if (dynamicObserver) {
      dynamicObserver.disconnect();
      dynamicObserver = null;
    }
    if (dynamicRefreshTimer) {
      clearTimeout(dynamicRefreshTimer);
      dynamicRefreshTimer = null;
    }
    dynamicObservedRoots.clear();
    if (attrResumeTimer) {
      clearTimeout(attrResumeTimer);
      attrResumeTimer = null;
    }
    attrBurstStart = 0;
    attrBurstCount = 0;
    attrPausedUntil = 0;
    if (sheetCheckTimer) {
      clearTimeout(sheetCheckTimer);
      sheetCheckTimer = null;
    }
    if (sheetPollTimer) {
      clearInterval(sheetPollTimer);
      sheetPollTimer = null;
    }
    if (themeObserver) {
      themeObserver.disconnect();
      themeObserver = null;
    }
    if (themeRecheckTimer) {
      clearTimeout(themeRecheckTimer);
      themeRecheckTimer = null;
    }
    dynamicStylesDirty = false;
    dynamicPendingRoots.clear();
    dynamicDirtyShadowRoots.clear();
    pendingRoots.clear();
  }

  /**
   * Sites often switch their own theme after load (YouTube toggles html[dark], Reddit html.theme-dark,
   * apps add class="dark" from localStorage). Re-run "already dark?" detection when those change.
   */
  function scheduleThemeRecheck() {
    if (!siteDetect) return;
    // Debounced: class churn (scroll/hover state classes on <body>) re-checks once things settle
    if (themeRecheckTimer) clearTimeout(themeRecheckTimer);
    themeRecheckTimer = setTimeout(() => {
      themeRecheckTimer = null;
      if (currentMode === "dynamic" && dynamicEngine) {
        dynamicEngine.redetect().then((changed) => {
          if (!changed) return;
          clearPreloadShield();
          if (currentMode === "dynamic" && document.body) rescanDynamicDocument();
        });
      } else if (currentMode === "invert") {
        updateInvertSourceTheme();
      }
    }, 400);
  }

  function startThemeObserver() {
    if (!themeObserver) {
      themeObserver = new MutationObserver(scheduleThemeRecheck);
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: [...THEME_ATTR_FILTER, "style"] });
      themeObserver.bodyObserved = false;
    }
    if (document.body && !themeObserver.bodyObserved) {
      themeObserver.observe(document.body, { attributes: true, attributeFilter: THEME_ATTR_FILTER });
      themeObserver.bodyObserved = true;
    }
  }

  function cleanupInvertDom() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    pendingRoots.clear();
    dom.restoreAllManagedTextNodes(managedTextNodes);
    clearOverrides();
    document.querySelectorAll("[data-dark-inverter-bg]").forEach((el) => {
      el.removeAttribute("data-dark-inverter-bg");
    });
    for (const sr of observedShadowRoots) removeShadowStyle(sr);
    observedShadowRoots.clear();
  }

  /**
   * Invert mode: decide whether the page is already dark. With detection on, an already-dark page is
   * left alone (no filter); with it off, a dark source keeps the white backdrop so it inverts cleanly.
   * Runs before <body> exists too (declarative signals only) so dark sites are not inverted on load.
   */
  function updateInvertSourceTheme() {
    if (currentMode !== "invert") return;
    const htmlEl = document.documentElement;
    const prevInvert = htmlEl.getAttribute("data-dark-inverter");
    const prevSource = htmlEl.getAttribute("data-dark-inverter-source");
    const wasSkipped = invertSkipped;
    if (prevInvert !== null) htmlEl.removeAttribute("data-dark-inverter");
    if (prevSource !== null) htmlEl.removeAttribute("data-dark-inverter-source");
    let verdict = null;
    try {
      verdict = dom.detectPageTheme({
        doc: document,
        win: window,
        getCS: (el) => getComputedStyle(el),
        parseColor: colorEngine ? colorEngine.parseColor : null,
        relativeLuminance: colorEngine ? colorEngine.relativeLuminance : null,
        hintSelectors,
      });
    } catch {
      verdict = null;
    }
    const isDark = Boolean(verdict && verdict.decided && verdict.dark);
    invertSkipped = siteDetect && isDark;
    if (invertSkipped) {
      cleanupInvertDom();
      return;
    }
    htmlEl.setAttribute("data-dark-inverter", "on");
    if (isDark) htmlEl.setAttribute("data-dark-inverter-source", "dark");
    if (wasSkipped && document.body) {
      scanSubtree(document.body);
      applyOverrides();
      startInvertObserver();
    }
  }

  function disableInvertMode() {
    document.documentElement.removeAttribute("data-dark-inverter");
    document.documentElement.removeAttribute("data-dark-inverter-source");
    invertSkipped = false;
    stopAllObservers();
    cleanupInvertDom();
    removeOverrideStyle();
  }

  function onDynamicFocusIn(e) {
    if (currentMode !== "dynamic" || !dynamicEngine || contrastLevel === "off") return;
    const el = e.target;
    if (!el || el.nodeType !== 1) return;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable) {
      dynamicEngine.runAutoContrast(el);
    }
  }

  function disableDynamicMode() {
    stopAllObservers();
    if (typeof document.removeEventListener === "function") {
      document.removeEventListener("focusin", onDynamicFocusIn, true);
      document.removeEventListener(PAGE_SHEETS_EVENT, onPageSheetsEvent, true);
      document.removeEventListener(PAGE_SHADOW_EVENT, onPageShadowEvent, true);
    }
    clearOverrides();
    removeOverrideStyle();
    if (iconClassifier) iconClassifier.setState({ enabled: false });
    if (dynamicEngine) dynamicEngine.disable();
  }

  function observeDynamicRoot(root) {
    if (!dynamicObserver || !root || dynamicObservedRoots.has(root)) return;
    dynamicObservedRoots.add(root);
    try {
      dynamicObserver.observe(root, DYNAMIC_OBSERVER_OPTIONS);
    } catch {
      // Ignore
    }
  }

  /** Processes and observes every shadow root under root, including shadow roots nested inside them. */
  function scanDynamicShadowRoots(root, depth = 0) {
    if (currentMode !== "dynamic" || !dynamicEngine || !root || depth > 12) return;
    const visit = (sr) => {
      dynamicEngine.processShadowRoot(sr);
      observeDynamicRoot(sr);
      if (iconClassifier) iconClassifier.scan(sr);
      scanDynamicShadowRoots(sr, depth + 1);
    };
    if (root.nodeType === Node.ELEMENT_NODE) {
      const ownSr = getShadowRoot(root);
      if (ownSr) visit(ownSr);
    }
    const all = root.querySelectorAll ? root.querySelectorAll("*") : [];
    for (const el of all) {
      const sr = getShadowRoot(el);
      if (sr) visit(sr);
    }
  }

  function scheduleSheetCheck(delay) {
    if (sheetCheckTimer || currentMode !== "dynamic" || !dynamicEngine) return;
    sheetCheckTimer = setTimeout(() => {
      sheetCheckTimer = null;
      if (currentMode !== "dynamic" || !dynamicEngine) return;
      dynamicEngine.checkSheetChanges().catch(() => {});
    }, delay);
  }

  function onPageSheetsEvent() {
    scheduleSheetCheck(40);
  }

  function onPageShadowEvent(e) {
    if (currentMode !== "dynamic") return;
    const host = e && e.target;
    if (!host || host.nodeType !== Node.ELEMENT_NODE || !host.isConnected) return;
    // The new shadow root is usually still empty; the refresh below scans it once filled
    dynamicPendingRoots.add(host);
    scheduleDynamicRefresh();
  }

  function pingPageHook() {
    if (pageHookConfirmed) return;
    try {
      document.dispatchEvent(new Event(PAGE_HOOK_PING_EVENT));
    } catch {
      // Ignore
    }
  }

  function onPageHookPong() {
    if (pageHookConfirmed) return;
    pageHookConfirmed = true;
    if (sheetPollTimer) {
      // Restart at the slow rate
      clearInterval(sheetPollTimer);
      sheetPollTimer = null;
      startSheetPolling();
    }
  }

  function startSheetPolling() {
    if (sheetPollTimer) return;
    pingPageHook(); // the hook answers synchronously when it is installed
    sheetPollTimer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      pingPageHook(); // it may be injected after this script (no guaranteed order at document_start)
      scheduleSheetCheck(0);
    }, pageHookConfirmed ? SHEET_POLL_HOOKED_MS : SHEET_POLL_MS);
  }

  function isEngineNode(node) {
    return (
      node &&
      node.nodeType === Node.ELEMENT_NODE &&
      (node.hasAttribute("data-dark-inverter-dynamic") ||
        node.hasAttribute("data-dark-inverter-dynamic-base") ||
        node.hasAttribute("data-dark-inverter-shadow") ||
        node.hasAttribute("data-dark-inverter-fixes") ||
        node.hasAttribute("data-dark-inverter-override-style"))
    );
  }

  /** Returns true when an attribute/text re-check may run now (rate limit for churny pages). */
  function takeAttrBudget() {
    const now = Date.now();
    if (now < attrPausedUntil) return false;
    if (now - attrBurstStart > ATTR_BURST_WINDOW_MS) {
      attrBurstStart = now;
      attrBurstCount = 0;
    }
    attrBurstCount++;
    if (attrBurstCount <= ATTR_BURST_LIMIT) return true;
    attrPausedUntil = attrBurstStart + ATTR_BURST_WINDOW_MS;
    if (!attrResumeTimer) {
      attrResumeTimer = setTimeout(() => {
        attrResumeTimer = null;
        if (currentMode === "dynamic" && document.body) {
          dynamicPendingRoots.add(document.body);
          scheduleDynamicRefresh();
        }
      }, Math.max(0, attrPausedUntil - now));
    }
    return false;
  }

  function scheduleDynamicRefresh() {
    if (dynamicRefreshTimer || currentMode !== "dynamic" || !dynamicEngine) return;
    dynamicRefreshTimer = setTimeout(() => {
      dynamicRefreshTimer = null;
      if (currentMode !== "dynamic" || !dynamicEngine) {
        dynamicPendingRoots.clear();
        dynamicDirtyShadowRoots.clear();
        dynamicStylesDirty = false;
        return;
      }
      // Prune detached shadow roots so long-lived SPAs don't accumulate observers
      for (const r of Array.from(dynamicObservedRoots)) {
        if (r !== document.documentElement && (!r || (r.host && !r.host.isConnected))) {
          dynamicObservedRoots.delete(r);
        }
      }
      const rescanStylesheets = dynamicStylesDirty;
      dynamicStylesDirty = false;
      const dirtyShadows = Array.from(dynamicDirtyShadowRoots).filter(
        (sr) => sr && (!sr.host || sr.host.isConnected)
      );
      dynamicDirtyShadowRoots.clear();
      const roots = deduplicatePendingRoots(Array.from(dynamicPendingRoots)).filter(
        (r) => r.isConnected
      );
      dynamicPendingRoots.clear();

      if (currentOverrides.length > 0) applyOverrides();
      dynamicEngine
        .refresh({
          contrastLevel,
          rescanStylesheets,
          roots: roots.length > 0 ? roots : undefined,
        })
        .then(() => {
          if (currentMode !== "dynamic") return;
          syncIcons(null);
          for (const sr of dirtyShadows) {
            if (sr.host && !sr.host.isConnected) continue;
            dynamicEngine.processShadowRoot(sr);
          }
          for (const r of roots) {
            if (!r.isConnected) continue;
            scanDynamicShadowRoots(r);
            if (iconClassifier) iconClassifier.scan(r);
          }
        });
    }, 120);
  }

  function handleDynamicMutations(mutations) {
    if (currentMode !== "dynamic" || !dynamicEngine) return;
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    let dirty = false;
    let changedEls = null;
    const noteChanged = (el) => {
      if (!el || el.nodeType !== Node.ELEMENT_NODE || el === htmlEl || el === bodyEl) return;
      if (!changedEls) changedEls = new Set();
      changedEls.add(el);
    };
    const noteStyleDirty = (node) => {
      const rootNode = node && typeof node.getRootNode === "function" ? node.getRootNode() : null;
      if (rootNode && rootNode.host) {
        dynamicDirtyShadowRoots.add(rootNode);
      } else {
        dynamicStylesDirty = true;
      }
      dirty = true;
    };
    for (const m of mutations) {
      const target = m.target;
      if (m.type === "childList") {
        if (target && target.nodeType === Node.ELEMENT_NODE && target.tagName === "STYLE") {
          // <style> text replaced/appended (CSS-in-JS, HMR)
          if (!isEngineNode(target)) noteStyleDirty(target);
          continue;
        }
        for (const added of m.addedNodes) {
          if (added.nodeType === Node.TEXT_NODE) {
            noteChanged(target);
            continue;
          }
          if (added.nodeType !== Node.ELEMENT_NODE || isEngineNode(added)) continue;
          if (added.tagName === "STYLE" || added.tagName === "LINK") {
            noteStyleDirty(added);
          } else {
            if (
              typeof added.querySelector === "function" &&
              added.querySelector('style, link[rel~="stylesheet"]')
            ) {
              noteStyleDirty(added);
            }
            dynamicPendingRoots.add(added);
          }
          dirty = true;
        }
        for (const removed of m.removedNodes) {
          if (
            removed.nodeType === Node.ELEMENT_NODE &&
            (removed.tagName === "STYLE" || removed.tagName === "LINK") &&
            !isEngineNode(removed)
          ) {
            noteStyleDirty(target); // drop the rewritten copy of a removed sheet
          }
        }
      } else if (m.type === "characterData") {
        const parent = target && target.parentNode;
        if (!parent || parent.nodeType !== Node.ELEMENT_NODE) continue;
        if (parent.tagName === "STYLE") {
          if (!isEngineNode(parent)) noteStyleDirty(parent);
        } else {
          noteChanged(parent);
        }
      } else if (m.type === "attributes") {
        if (!target || target.nodeType !== Node.ELEMENT_NODE) continue;
        // Our own inline writes would otherwise re-trigger a pass forever
        if (m.attributeName === "style" && dynamicEngine.isOwnStyleState(target)) continue;
        noteChanged(target);
      }
    }
    if (changedEls && takeAttrBudget()) {
      for (const el of changedEls) dynamicPendingRoots.add(el);
      dirty = true;
    }
    if (dirty) scheduleDynamicRefresh();
  }

  function startDynamicObserver() {
    if (dynamicObserver || !document.documentElement) return;
    dynamicObserver = new MutationObserver(handleDynamicMutations);
    observeDynamicRoot(document.documentElement);
  }

  async function enableDynamicMode() {
    if (!dynamicEngine) {
      enableInvertMode();
      return;
    }
    applyOverrides();
    await dynamicEngine.enable({
      contrastLevel,
      theme: siteMode === "light" ? "light" : "dark",
      detect: siteDetect,
      hints: hintSelectors,
    });
    if (currentMode !== "dynamic") return;
    startDynamicObserver();
    syncIcons(null);
    if (document.body) {
      rescanDynamicDocument();
      clearPreloadShield();
    }
    if (typeof document.addEventListener === "function") {
      document.addEventListener("focusin", onDynamicFocusIn, true);
      document.addEventListener(PAGE_SHEETS_EVENT, onPageSheetsEvent, true);
      document.addEventListener(PAGE_SHADOW_EVENT, onPageShadowEvent, true);
    }
    startSheetPolling();
    startThemeObserver();
  }

  function enableInvertMode() {
    clearPreloadShield();
    updateInvertSourceTheme();
    startThemeObserver();
    if (document.body) {
      if (!invertSkipped) {
        scanSubtree(document.body);
        applyOverrides();
        startInvertObserver();
      }
      return;
    }
    if (!bodyWaitObserver) {
      bodyWaitObserver = new MutationObserver(() => {
        if (document.body) {
          bodyWaitObserver.disconnect();
          bodyWaitObserver = null;
          if (currentMode === "invert") {
            startThemeObserver();
            updateInvertSourceTheme();
            if (!invertSkipped) {
              scanSubtree(document.body);
              applyOverrides();
              startInvertObserver();
            }
          }
        }
      });
      bodyWaitObserver.observe(document.documentElement, { childList: true });
    }
  }

  async function applyMode(nextMode, overrides, level, detect) {
    currentOverrides = Array.isArray(overrides) ? overrides : [];
    contrastLevel = matcher.resolveContrastLevel({ contrastLevel: level });
    const prevSiteMode = siteMode;
    const prevDetect = siteDetect;
    siteMode = nextMode === "invert" || nextMode === "light" ? nextMode : "dynamic";
    siteDetect = detect !== false;

    // "dynamic" and "light" both run the CSS engine (different target theme); "invert" uses filters
    const targetMode =
      nextMode === "invert" ? "invert" : nextMode === "dynamic" || nextMode === "light" ? "dynamic" : "off";

    if (targetMode === "off") {
      clearPreloadShield();
      if (currentMode === "invert") disableInvertMode();
      else if (currentMode === "dynamic") disableDynamicMode();
      currentMode = "off";
      removeSiteFixStyle();
      return;
    }

    // Scoped by the <html> mode attributes, so it is inert until a mode actually applies
    ensureSiteFixStyle();

    if (currentMode !== targetMode) {
      if (currentMode === "invert") disableInvertMode();
      else if (currentMode === "dynamic") disableDynamicMode();
      currentMode = targetMode;

      if (targetMode === "dynamic") {
        await enableDynamicMode();
      } else {
        enableInvertMode();
      }
      return;
    }

    if (currentMode === "dynamic" && dynamicEngine) {
      applyOverrides();
      await dynamicEngine.refresh({
        contrastLevel,
        theme: siteMode === "light" ? "light" : "dark",
        detect: siteDetect,
        hints: hintSelectors,
      });
      clearPreloadShield();
      if (currentMode === "dynamic") {
        applyOverrides();
        if (document.body) rescanDynamicDocument();
      }
    } else if (currentMode === "invert") {
      if (prevDetect !== siteDetect || prevSiteMode !== siteMode) updateInvertSourceTheme();
      if (document.body && !invertSkipped) applyOverrides();
    }
  }

  function collectMatchingOverrides(overridesObj, href, origin) {
    if (!overridesObj || typeof overridesObj !== "object" || Array.isArray(overridesObj)) {
      return [];
    }
    const collected = [];
    const seen = new Set();
    for (const [key, list] of Object.entries(overridesObj)) {
      if (!Array.isArray(list)) continue;
      if (key !== origin && !matcher.matchesSitePattern(key, href)) continue;
      for (const item of list) {
        if (!item || typeof item.selector !== "string") continue;
        if (seen.has(item.selector)) continue;
        seen.add(item.selector);
        collected.push(item);
      }
    }
    return collected;
  }

  async function syncFromStorage() {
    const seq = ++syncSeq;
    try {
      const stored = await chrome.storage.local.get([
        "darkSites",
        "overrides",
        "contrastLevel",
        "autoContrast",
        "smartIcons",
      ]);
      if (seq !== syncSeq) return;
      smartIcons = stored.smartIcons !== false;
      const darkSites = stored.darkSites || [];
      const overrides = stored.overrides || {};
      const href = location.href;
      lastUrl = href;
      const settings = matcher.resolveSiteSettings(darkSites, href);
      const siteOverrides = collectMatchingOverrides(overrides, href, location.origin);
      currentSiteFixes = settings && siteFixesApi ? siteFixesApi.resolveSiteFixes(href, matcher) : null;
      hintSelectors = currentSiteFixes ? Array.from(currentSiteFixes.darkHints) : [];
      if (dynamicEngine) dynamicEngine.setSiteFixes(currentSiteFixes);
      await applyMode(
        settings ? settings.mode : "off",
        siteOverrides,
        matcher.resolveContrastLevel(stored, settings ? settings.contrast : null),
        settings ? settings.detect : true
      );
    } catch (err) {
      diagNote(`sync failed: ${(err && err.message) || err}`);
      clearPreloadShield();
    }
  }

  function onPossibleUrlChange() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      syncFromStorage();
    }
  }

  window.addEventListener("popstate", onPossibleUrlChange);
  window.addEventListener("hashchange", onPossibleUrlChange);

  function isExtensionContextAlive() {
    try {
      return Boolean(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  // See TAKEOVER_EVENT: runs synchronously inside the newcomer's dispatchEvent, so this copy has
  // restored the page before the new one reads it.
  function onTakeoverRequest() {
    if (isExtensionContextAlive()) return;
    document.removeEventListener(TAKEOVER_EVENT, onTakeoverRequest);
    document.removeEventListener(PAGE_HOOK_PONG_EVENT, onPageHookPong, true);
    window.removeEventListener("popstate", onPossibleUrlChange);
    window.removeEventListener("hashchange", onPossibleUrlChange);
    syncSeq++; // drop any in-flight syncFromStorage result
    clearPreloadShield();
    if (currentMode === "invert") disableInvertMode();
    else if (currentMode === "dynamic") disableDynamicMode();
    currentMode = "off";
    removeSiteFixStyle();
    // Same window object when the isolated world is reused: let the newcomer past its load guard
    window.__darkInverterContentLoaded = false;
  }
  document.addEventListener(TAKEOVER_EVENT, onTakeoverRequest);
  document.addEventListener(PAGE_HOOK_PONG_EVENT, onPageHookPong, true);

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        if (currentMode === "invert" && document.body) {
          updateInvertSourceTheme();
          if (!invertSkipped) {
            scanSubtree(document.body);
            applyOverrides();
          }
        } else if (currentMode === "dynamic" && dynamicEngine) {
          applyOverrides();
          startThemeObserver();
          dynamicEngine
            .refresh({ contrastLevel, redetectTheme: true })
            .then(() => {
              clearPreloadShield();
              if (currentMode === "dynamic") {
                applyOverrides();
                if (document.body) rescanDynamicDocument();
              }
            });
        }
      },
      { once: true }
    );
  }

  window.addEventListener(
    "load",
    () => {
      if (currentMode === "invert" && document.body) {
        updateInvertSourceTheme();
        if (!invertSkipped) {
          scanSubtree(document.body);
          applyOverrides();
        }
      } else if (currentMode === "dynamic" && dynamicEngine) {
        applyOverrides();
        dynamicEngine
          .refresh({ contrastLevel, redetectTheme: true })
          .then(() => {
            clearPreloadShield();
            if (currentMode === "dynamic") {
              applyOverrides();
              if (document.body) rescanDynamicDocument();
            }
          });
      }
    },
    { once: true }
  );

  function computeOverrideStats() {
    const totalRules = Array.isArray(currentOverrides) ? currentOverrides.length : 0;
    let activeRules = 0;
    const matched = new Set();
    if (Array.isArray(currentOverrides)) {
      for (const o of currentOverrides) {
        if (!o || !o.enabled || typeof o.selector !== "string") continue;
        activeRules++;
        try {
          queryOverrideTargets(o.selector).forEach((el) => matched.add(el));
        } catch {
          // Ignore invalid selector
        }
      }
    }
    return { ok: true, activeRules, totalRules, matchedElements: matched.size };
  }

  // ── Diagnostic log ────────────────────────────────────────────────────────────
  // Built only when the user clicks "Copy diagnostic log". Plain text meant to be pasted into an
  // issue or an AI chat. It carries no page text: element snippets are the opening tag only.
  const DIAG_MAX_ELEMENTS = 12;
  const DIAG_PER_SELECTOR = 3;

  function diagTrim(value, max = 160) {
    const s = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    return s.length > max ? s.slice(0, max) + "…" : s;
  }

  /** Strips query strings and fragments from URLs so tokens in them are not copied. */
  function diagStripUrl(value) {
    return String(value || "").replace(/([a-z][a-z0-9+.-]*:\/\/[^\s"')?#]*)[?#][^\s"')]*/gi, "$1?…");
  }

  function diagOpeningTag(el) {
    const parts = [el.tagName.toLowerCase()];
    for (const attr of Array.from(el.attributes || [])) {
      const name = attr.name;
      if (name === "value" || name.startsWith("on")) continue;
      if (name.startsWith("data-dark-inverter")) continue;
      parts.push(`${name}="${diagTrim(diagStripUrl(attr.value), 80)}"`);
      if (parts.length > 12) {
        parts.push("…");
        break;
      }
    }
    return `<${parts.join(" ")}>`;
  }

  /** Background actually behind el: composites ancestor backgrounds until an opaque one. */
  function diagEffectiveBackground(el) {
    if (!colorEngine) return "";
    const layers = [];
    let cur = el;
    let guard = 0;
    while (cur && cur.nodeType === 1 && guard++ < 60) {
      const c = colorEngine.parseColor(getComputedStyle(cur).backgroundColor);
      if (c && (c.a ?? 1) > 0) {
        layers.push(c);
        if ((c.a ?? 1) >= 1) break;
      }
      cur = getParentCrossingShadow(cur);
    }
    let base = { r: 255, g: 255, b: 255, a: 1 }; // canvas default
    for (let i = layers.length - 1; i >= 0; i--) base = colorEngine.compositeOver(layers[i], base);
    return base;
  }

  function diagKind(el, cs) {
    const tag = el.tagName;
    if (tag === "IMG" || tag === "PICTURE") return "image";
    if (tag === "SVG" || tag === "svg" || el instanceof SVGElement) return "svg";
    if (tag === "CANVAS") return "canvas";
    if (tag === "VIDEO" || tag === "IFRAME" || tag === "EMBED" || tag === "OBJECT") return "media";
    if (cs.backgroundImage && cs.backgroundImage !== "none") {
      return /url\(/i.test(cs.backgroundImage) ? "background-image (sprite/raster)" : "background-gradient";
    }
    if (cs.maskImage && cs.maskImage !== "none") return "css-mask icon";
    if (el.children.length === 0 && (el.textContent || "").trim()) return "text";
    return "container";
  }

  function diagDescribeElement(el, label) {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const lines = [`### ${label}`];
    lines.push(`- tag: \`${diagTrim(diagOpeningTag(el), 300)}\``);
    lines.push(`- kind: ${diagKind(el, cs)}, size ${Math.round(rect.width)}×${Math.round(rect.height)}`);
    lines.push(`- color: ${cs.color} · background-color: ${cs.backgroundColor}`);
    const bg = diagEffectiveBackground(el);
    if (bg) {
      const bgText = `rgb(${bg.r}, ${bg.g}, ${bg.b})`;
      const fg = colorEngine.parseColor(cs.color);
      const ratio = fg ? colorEngine.contrastRatio(colorEngine.compositeOver(fg, bg), bg) : null;
      lines.push(`- effective background: ${bgText}${ratio ? ` · text contrast ${ratio.toFixed(2)}:1` : ""}`);
    }
    if (cs.backgroundImage && cs.backgroundImage !== "none") {
      lines.push(`- background-image: ${diagTrim(diagStripUrl(cs.backgroundImage), 200)}`);
    }
    if (el instanceof SVGElement || el.querySelector?.("svg")) {
      lines.push(`- fill: ${cs.fill} · stroke: ${cs.stroke}`);
    }
    if (cs.filter && cs.filter !== "none") lines.push(`- filter: ${cs.filter}`);
    if (cs.mixBlendMode && cs.mixBlendMode !== "normal") lines.push(`- mix-blend-mode: ${cs.mixBlendMode}`);
    if (cs.opacity !== "1") lines.push(`- opacity: ${cs.opacity}`);
    const marks = Array.from(el.attributes)
      .filter((a) => a.name.startsWith("data-dark-inverter"))
      .map((a) => `${a.name}="${diagTrim(a.value, 40)}"`);
    lines.push(`- extension marks: ${marks.length ? marks.join(" ") : "none"}`);
    return lines.join("\n");
  }

  function diagFindAll(selector) {
    try {
      return queryOverrideTargets(selector);
    } catch {
      return null;
    }
  }

  async function buildDiagnosticReport() {
    const out = [];
    const manifest = chrome.runtime.getManifest();
    const state = getPageState();
    let stored = {};
    try {
      stored = await chrome.storage.local.get(["darkSites", "contrastLevel", "autoContrast", "smartIcons"]);
    } catch {
      // Storage unavailable; report what we have
    }
    const entry = matcher.resolveSiteEntry ? matcher.resolveSiteEntry(stored.darkSites || [], location.href) : null;

    out.push("# Dark Inverter diagnostic log");
    out.push(`- extension: ${manifest.name} ${manifest.version}`);
    out.push(`- page: ${location.origin}${location.pathname}`);
    out.push(`- browser: ${navigator.userAgent}`);
    out.push(`- viewport: ${innerWidth}×${innerHeight} @${devicePixelRatio}x · OS prefers ${matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"}`);
    out.push(`- generated: ${new Date().toISOString()}`);

    out.push("\n## Settings");
    if (entry) {
      out.push(`- site rule: \`${entry.pattern}\` · mode ${entry.mode} · skip-if-already-themed ${entry.detect !== false}`);
      if (entry.excludes && entry.excludes.length) out.push(`- excludes: ${entry.excludes.join(", ")}`);
    } else {
      out.push("- site rule: none (extension is off for this page)");
    }
    out.push(`- contrast: ${contrastLevel} (global ${stored.contrastLevel ?? "AAA"}${entry && entry.contrast != null ? `, site ${entry.contrast}` : ""})`);
    out.push(`- smart icons: ${smartIcons}`);
    out.push(`- bundled site fixes: ${currentSiteFixes ? "yes" : "none"}`);

    out.push("\n## Engine state");
    out.push(`- running mode: ${state.mode} · target theme: ${state.theme}`);
    const detection = dynamicEngine && dynamicEngine.getLastDetection ? dynamicEngine.getLastDetection() : null;
    if (detection) {
      out.push(`- page theme detection: ${detection.dark ? "dark" : "light"} (${detection.decided ? "decided" : "undecided"}, ${detection.reason})`);
    }
    if (currentMode === "dynamic" && dynamicEngine && dynamicEngine.getStats) {
      const s = dynamicEngine.getStats();
      out.push(`- stylesheets: ${s.sources} seen, ${s.rewritten} rewritten, ${s.pending} loading, ${s.failed.length} failed`);
      for (const f of s.failed) out.push(`  - failed: ${diagStripUrl(f.href)} (${diagTrim(f.error, 80)})`);
      out.push(`- shadow roots: ${s.shadowRoots} · adopted-sheet roots: ${s.adoptedRoots}`);
      out.push(`- rewrites: ${s.inlineRewrites} inline styles, ${s.svgAttrRewrites} SVG attributes, ${s.contrastFixes} contrast fixes`);
      const inverted = document.querySelectorAll('[data-dark-inverter-img="invert"]').length;
      out.push(`- smart-icon inversions: ${inverted}`);
    } else if (currentMode === "invert") {
      out.push("- note: Invert mode filters <html>; computed colors below are before that filter");
    }
    out.push(`- has <canvas>: ${document.querySelector("canvas") ? "yes" : "no"} · <video>: ${document.querySelector("video") ? "yes" : "no"} · iframes: ${document.querySelectorAll("iframe").length}`);

    out.push("\n## Element overrides");
    const elementBlocks = [];
    const lastPick = typeof window.__darkInverterLastPick === "string" ? window.__darkInverterLastPick : "";
    if (lastPick) {
      const found = diagFindAll(lastPick);
      if (found && found[0]) elementBlocks.push(diagDescribeElement(found[0], `Last picked element: \`${lastPick}\``));
      else elementBlocks.push(`### Last picked element: \`${lastPick}\`\n- no longer on the page`);
    }
    if (!currentOverrides.length) out.push("- none for this page");
    for (const o of currentOverrides) {
      if (!o || typeof o.selector !== "string") continue;
      const found = diagFindAll(o.selector);
      const count = found === null ? "invalid selector" : `${found.length} match${found.length === 1 ? "" : "es"}`;
      out.push(`- \`${o.selector}\` · ${o.action || "invert"} · ${o.enabled ? "on" : "off"} · ${count}`);
      if (!found) continue;
      for (const el of found.slice(0, DIAG_PER_SELECTOR)) {
        if (elementBlocks.length >= DIAG_MAX_ELEMENTS) break;
        elementBlocks.push(diagDescribeElement(el, `Override \`${o.selector}\``));
      }
    }

    if (elementBlocks.length) {
      out.push("\n## Elements");
      out.push(elementBlocks.join("\n\n"));
    }

    if (diagNotes.length) {
      out.push("\n## Recent extension errors");
      for (const n of diagNotes) out.push(`- ${n}`);
    }

    out.push("\n## What I see / what I tried");
    out.push("- Problem: ");
    out.push("- Tried in DevTools (and whether it worked): ");
    return out.join("\n");
  }

  function getPageState() {
    let theme = "off";
    if (currentMode === "dynamic" && dynamicEngine) theme = dynamicEngine.getTargetTheme();
    else if (currentMode === "invert") theme = invertSkipped ? "skip" : "dark";
    return { ok: true, mode: currentMode, siteMode, detect: siteDetect, theme };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "page-state") {
      sendResponse(getPageState());
      return false;
    }
    if (msg?.type === "sync") {
      syncFromStorage().then(() => sendResponse({ ok: true }));
      return true;
    }
    if (msg?.type === "override-stats") {
      sendResponse(computeOverrideStats());
      return false;
    }
    if (msg?.type === "diagnose") {
      buildDiagnosticReport().then(
        (text) => sendResponse({ ok: true, text }),
        (err) => sendResponse({ ok: false, error: String((err && err.message) || err) })
      );
      return true;
    }
  });

  syncFromStorage();
})();