[![stable](https://img.shields.io/github/v/release/lnguyenhoang42/dark-inverter?filter=!*-*&label=stable)](https://github.com/lnguyenhoang42/dark-inverter/releases/latest)
[![pre-release](https://img.shields.io/github/v/release/lnguyenhoang42/dark-inverter?include_prereleases&filter=!2-*&label=pre-release)](https://github.com/lnguyenhoang42/dark-inverter/releases)
# dark-inverter

> [!WARNING]
> This extension was generated using AI-assisted tool. While functional, please review the code thoroughly before use and test extensively in your environment.

Switch any site's theme cleanly with one click — powered by a semantic **Dynamic CSS Color Engine** (default) with an optional **Invert** filter fallback.

---

## Setup

Make sure to enable developer mode first.

- Click `Code` → Download ZIP → Extract to a folder.
- `brave://extensions` or `chrome://extensions` → **Load unpacked** → select the folder with the source code.
- Click the **D** icon to toggle, or use `Alt + Shift + D`.

## Features

- **Dynamic CSS Engine (default):** Rewrites CSS colors and custom properties semantically without putting `filter` on `<body>`/`<html>`, so `position: fixed` sidebars and modals (e.g. YouTube navigation, language/confirmation dialogs), video embeds, fullscreen players, photos, and native emojis stay 100% intact. Pages that are already dark (YouTube, Reddit, Facebook, dark wikis, ...) are detected and left unchanged by default; choose **Light** mode to turn a dark page light instead, or untick "Leave the page unchanged if it already has this theme" to always apply. Keeps up with pages that change after load: CSS-in-JS rules, constructable/adopted stylesheets, nested Shadow DOM, class/style toggles, and SVG `fill`/`stroke` attributes are all re-themed.
- **Contrast Guard & Per-Site Clarity Slider (Off / AA / AAA / 3:1–10:1):** Selectable globally and per-site in Popup & Options (default **WCAG AAA**). In Dynamic mode it finds hard-to-read text, links, and inputs and adjusts their lightness while keeping their hue: AAA targets 7:1 (4.5:1 for large text), AA targets 4.5:1 (3:1 for large text), or fine-tune any target ratio with the contrast slider. It never lowers an element's existing contrast. Where text alone cannot reach the target (e.g. saturated red/blue buttons), the button background is adjusted too.
- **Zero-Flash Loading:** Registers dynamic `document_start` preload scripts so saved sites stay dark from the very first paint while loading.
- **Flexible Site Rules, Modes & Tags:** Add or edit saved sites in Options for subdomains (`*.example.com`), paths (`/tag/*`), queries (`?tag=x`), and `#hash` fragments, choose per-site `Dynamic`, `Invert`, or `Light` mode, and organize sites with filterable tags.
- **Invert Fallback Mode:** Classic `invert(100%) hue-rotate(180deg)` mode with video-player container protection, Shadow DOM media support, and React-safe native Unicode emoji preservation for canvas/PDF edge cases.
- **Element Picker:** Pick specific elements on any page and choose how to fix them — **Invert** (icons/canvases), **Keep original** (logos/swatches), or **High contrast** (boost text clarity) — with editable actions in Options and on-demand match counts in the popup. Works inside web components too (Reddit, YouTube): such picks are saved as `host >>> inner` selectors.
- **Backup & Share:** Export your saved sites and element overrides to a JSON file from Options, or import one. Importing only adds entries you don't have yet and never changes existing ones; nothing is fetched remotely.
- **Built-in Site Fixes:** A small bundled table handles pages a generic engine cannot reach on its own: Google Docs' canvas-rendered editor and sprite icons, the Fandom logo, and the native dark themes of Facebook, YouTube and Reddit. It ships with the extension and is never fetched remotely.
- **Smart Icon Inversion (experimental):** In Dynamic mode, small dark monochrome icons, sprites and logos that would vanish on the dark background are sampled once and inverted; photos, avatars and colorful logos are left alone. Can be turned off in Options.
> ⚠️ This extension inverts page colors. Some sites may display incorrectly. Use element overrides to fix specific issues.

---

Some site-fix selectors are derived from Dark Reader's site configuration (MIT License); see [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).

For dark mode on Cloudflare error pages, see: https://gist.github.com/lnguyenhoang42/ffe5d4d96d14a4b39f3af5e134663d66
