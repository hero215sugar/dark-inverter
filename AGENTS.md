# AGENTS.md

Guidance for AI coding agents (Codex, Claude Code, Cursor, Copilot, etc.) working in this repository.

## Project constraints

- Chrome/Brave **Manifest V3** extension: **zero dependencies, no build step, pure vanilla JS/HTML/CSS**. Files are loaded exactly as they sit in the repo root.
- **Do not commit test suites, package manifests, or other tooling.** The maintainer has asked for these to stay out of PRs. Keep any throwaway test harness outside the repo.
- PRs must **disclose AI assistance**. The README also carries an AI-generated warning banner.
- UI code renders with `textContent` only. There is no `innerHTML` anywhere; keep it that way.

## Visual ground truth: native dark vs. Dark Inverter

Don't treat theming as a vague "make it dark or light" task, and don't over-engineer hacks to perfect every site on Earth. Evaluate changes against **dual-theme reference sites** (sites with both a native light and a native dark mode):

1. Open the site's **native dark mode** as the ground-truth reference.
2. Open the site's **native light mode** with **Dark Inverter** enabled (`Dynamic` mode).
3. Compare the two across the **four core element classes** and fix concrete divergences:
   - **Text:** Must meet the active contrast level (AA 4.5 / 3.0 large; AAA 7.0 / 4.5 large), with muted labels and placeholders still legible. Measure translucent text composited over its background. Leave text painted directly over images/video untouched (media-aware hit-test).
   - **Icons:** Distinguish how icons are built:
     - *Vector / CSS-variable icons* (inline `<svg>`, icon fonts): recolor via CSS variables, CSS rules, and SVG presentation attributes (`fill`, `stroke`, `stop-color`, `flood-color`).
     - *Monochrome raster / wordmark icons* (PNG sprites, black `<img src="*.svg">`): CSS color parsing can't reach pixels; invert with `filter: invert(1) hue-rotate(180deg)` (the filter Wikipedia uses natively on `.skin-invert`).
     - *Colorful brand marks & color swatches:* leave untouched.
   - **Video:** Never recolor or double-invert `<video>`, player containers/HUDs (`.html5-video-player`, `.ytp-*`, `.video-js`, etc.), or fullscreen top-layer players. Fixed dialogs, consent banners, and `<dialog>.showModal()` / `:popover-open` overlays must stay visible and centered (#6).
   - **Images:** Photos, thumbnails, avatars, and full-color illustrations keep their original colors. Only monochrome icons/wordmarks/sprites invert.

### Reference site behaviors

- **YouTube:** Red play button identical in both modes; only the `YouTube` / `Premium` wordmark flips via CSS variables / SVG color. Video surfaces, player chrome (`.ytp-*`), and hover-preview controls over thumbnails must not be recolored. Native dark signal: `html[dark]`.
- **Wikipedia:** 3D globe and article photos stay uninverted; monochrome wordmarks and UI icons flip via `filter: invert(1) hue-rotate(180deg)` (`.skin-invert`). Native dark signal: `html.skin-theme-clientpref-night`.
- **Reddit (`shreddit-*`):** Deeply nested Web Components with shared `adoptedStyleSheets` and low-alpha translucent borders (`rgba(255,255,255,0.1)` / `rgba(0,0,0,0.1)`) that act as relative overlays, not solid colors. Native dark signal: `html.theme-dark`.
- **Google Docs:** Document body is an HTML5 `<canvas>`; toolbar icons are dark PNG sprite sheets (filter-inverted via `site-fixes.js`). Color swatches and `.cell-input` keep their authored inline colors.
- **Fandom:** Inline SVG `fill`/`stroke` presentation attributes and brand wordmarks (`site-fixes.js` protects brand SVG sprites).
- **One-off quirks:** Keep generic rules simple. Prefer **Element Overrides** or small bundled entries in `site-fixes.js` over brittle site-specific heuristics in the core engine.

## Git

- Branch new work from `main` and open PRs against `main`.
- Some files have CRLF line endings; use `git diff --ignore-cr-at-eol` to see real changes. Don't churn line endings in unrelated lines.

## Running / debugging

There is no build, lint, or test command.

- Load the repo folder as an unpacked extension (`chrome://extensions` or `brave://extensions` → Developer mode → **Load unpacked**). After editing, click reload on the extension card, then reload the target tab.
- Background logs: Extensions → Inspect views → **service worker**. Content-script logs appear in the page's DevTools console.
- Toggle the current site with the popup or `Alt+Shift+D`.
- The pure modules (`site-matcher.js`, `site-fixes.js`, `color-engine.js`, `dom-processor.js`, `dynamic-engine.js`, `icon-classifier.js`) export via `module.exports` when `module` exists and via `globalThis.DarkInverter*` otherwise, so they can be exercised by an out-of-repo harness.

## Architecture

### No static content scripts; everything is registered at runtime
`manifest.json` declares no `content_scripts`. `background.js` (service worker; `importScripts("site-matcher.js")`) reads `darkSites` from `chrome.storage.local` and calls `chrome.scripting.registerContentScripts`. Up to three script sets, all at `document_start`, top frame only (`allFrames: false`):

- **`dark-inverter-preload`**: `dark-mode.css` + `preload.js` + `CONTENT_JS_FILES`. For exact-match dark-target patterns with no `excludes`, port, query, hash, or `mode: "light"`. `preload.js` sets `data-dark-inverter-preload="on"` synchronously to prevent a white flash.
- **`dark-inverter-conditional`**: `dark-mode.css` + `CONTENT_JS_FILES`, no preload shield. For wildcard/query/hash/port/IPv6/excluded/`mode: "light"` patterns; `content.js` decides at runtime whether the URL matches.
- **`dark-inverter-page-hook`**: `page-hook.js` in `world: "MAIN"`. Payload-free notifier for CSSOM mutations (`insertRule`, `replaceSync`, `replace`), `adoptedStyleSheets` assignments/ObservableArray mutators, and `attachShadow`.

`site-matcher.js` `buildRegistrationPlan()` splits patterns across these sets. Registration is serialized through a promise queue, with a per-pattern non-persistent probe fallback if bulk registration fails. To change the content-script file list, edit `CONTENT_JS_FILES` in `background.js`.

### Shared modules via globals (load order matters)
1. `site-matcher.js` → `DarkInverterMatcher`
2. `site-fixes.js` → `DarkInverterSiteFixes`
3. `color-engine.js` → `DarkInverterColor`
4. `dom-processor.js` → `DarkInverterDom`
5. `dynamic-engine.js` → `DarkInverterDynamic`
6. `icon-classifier.js` → `DarkInverterIcons`
7. `content.js` (top-frame coordinator)

`popup.html` and `options.html` load `site-matcher.js` directly so pattern validation and normalization are shared across background, content scripts, and UI.

### Engines, gating, and contrast guard (`content.js`)
- **Theme detection (`dom-processor.js` `detectPageTheme`)**: bundled site `darkHint` → `html`/`body` theme attributes/classes → `<meta name="color-scheme" i>` → computed `color-scheme` (with OS dark check) → 4×4 shadow-piercing `elementFromPoint` luminance grid. With `detect: true` (default), pages already in the target theme are skipped. Users can toggle "Skip if already dark/light" per site, or use `mode: "light"` to flip a dark site to light.
- **Dynamic (default; `mode: "dynamic"` or `"light"`)**:
  - `dynamic-engine.js` reads same-origin `<style>`/`<link>` via CSSOM (incl. `@import`), cross-origin `<link>` sheets via the background `fetch-css` proxy, and `document`/`ShadowRoot` `adoptedStyleSheets` (a shared per-source override `CSSStyleSheet` spliced right after each source).
  - Colors are rewritten by `color-engine.js` (hex, `rgb`/`hsl`/`oklab`/`oklch`, CSS Color 4 `none`, CSS Nesting, `@media`/`@container` range queries, `var(--x, fallback)`, custom properties, relative translucent overlays, scrim preservation, a dedicated `shadow` role).
  - Inline `style` colors and SVG presentation attributes (`fill`, `stroke`, `stop-color`, `flood-color`) are rewritten reversibly.
  - `icon-classifier.js` (`smartIcons` toggle) samples small icons (`<= 64×64` or thin `<= 8px`) via `createImageBitmap` + `OffscreenCanvas` (or SVG text inspection) and marks dark monochrome glyphs on darkened surfaces with `data-dark-inverter-img="invert"`.
- **Invert (fallback; `mode: "invert"`)**:
  - `dark-mode.css` applies `filter: invert(100%) hue-rotate(180deg)` on `html` (not `body`, so `position: fixed` dialogs stay pinned, #6) and handles top-layer `dialog:modal`, `:popover-open`, `:fullscreen` (incl. `body:fullscreen`).
  - Media, video players, `url()` backgrounds, and `<di-emoji>` wrappers are counter-inverted. When `invertSkipped` is true, Invert mode leaves the DOM untouched.
- **Auto-Contrast Guard (`contrastLevel`: `"off" | "AA" | "AAA"`, default `"AAA"`)**: batched read-then-write passes in `dynamic-engine.js` with size-aware WCAG targets, mid-luminance background nudging, and media-aware `elementsFromPoint` hit-testing.
- **Clean teardown:** State lives on `<html>` and elements as `data-dark-inverter*` attributes (`-preload`, `-source`, `-dynamic`, `-override`, `-bg`, `-contrast`, `-emoji`, `-shadow`, `-img`, `-fill`/`-stroke`/`-stop-color`/`-flood-color`, `-fixes`). Disabling or skipping must remove all of them and restore contrast fixes *before* inline styles.

### Storage (`chrome.storage.local`)
- **`darkSites`**: array of `{ pattern, tags, mode, detect, contrast, excludes }`. `mode`: `"dynamic" | "invert" | "light"`; `detect`: boolean, default `true`; `contrast`: `null` (inherit) or `"off" | "AA" | "AAA" | number` 3..18. Always pass through `site-matcher.js` normalizers.
- **`overrides`**: `{ [origin]: [{ selector, tag, action, enabled }] }` (`selector` may cross shadow roots as `host >>> inner`, see `site-matcher.js` `splitDeepSelector`; Options can export/import sites + overrides as JSON via `buildSettingsExport` / `parseSettingsImport` / `mergeSettingsImport`, add-only), from the element picker (`picked` message; `action`: `"invert" | "keep" | "contrast"`) or Options.
- **`contrastLevel`**: `"off" | "AA" | "AAA" | number` (legacy `autoContrast: false` migrates to `"off"`; default `"AAA"`).
- **`smartIcons`**: boolean, default `true`.

`background.js` listens to `storage.onChanged` to re-register scripts and push `{ type: "sync" }` to tabs.

### Messages
- `fetch-css` (content → background): proxies cross-origin CSS (`text/css`, 1.5 MB cap, 40-entry LRU).
- `fetch-image` (content → background): proxies small cross-origin images for pixel classification (`IMAGE_TYPES` allowlist, 512 KB cap).
- `picked` (content → background): saves an element override.
- `sync` (background → content): re-applies settings in the tab.
- `page-state` (popup → content): reports current mode/skip state.
- `override-stats` (popup → content): on-demand override match counts.

### Security-sensitive code (do not regress)
- **`fetch-css` / `fetch-image` proxies in `background.js`**:
  - Require `sender.frameId === 0` and validate `sender.url` origin against `sender.tab.url` on saved Dynamic/Light-mode sites.
  - Refuse every redirect (`fetchWithoutRedirects`): `redirect: "manual"` yields an opaque `opaqueredirect` with no readable `Location`, so a hop can never be vetted before it is sent, and `follow` would send it first (blind SSRF).
  - Block loopback, private, link-local, multicast, and reserved IPv4/IPv6 ranges, trailing-dot hosts (`localhost.`), `.local`/`.internal`, LAN suffixes (`.lan`, `.home.arpa`, `.localdomain`, `.intranet`, `.corp`, `.home`, `.private`), and single-label intranet hostnames.
  - Never serve or cache private/loopback CSS across public tabs (`cssCache` checks `finalUrl` and skips private hosts).
  - Use `credentials: "omit"`, strict MIME checks, streamed byte caps, and cancel response bodies on early returns.
- **Pattern validation**: iterative glob, no regex backtracking; rejects `sub.*.com` and invalid IPv4 octets; supports bracketed IPv6 hosts.
- **`tabs.onUpdated`**: guards `changeInfo.status !== "loading"` to avoid racing `document_start`.
