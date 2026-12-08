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

- **Dynamic CSS Engine (default):** Rewrites CSS colors and custom properties semantically without putting `filter` on `<body>`/`<html>`, so `position: fixed` sidebars and modals (e.g. YouTube navigation, language/confirmation dialogs), video embeds, fullscreen players, photos, and native emojis stay 100% intact. Works both light → dark and dark → crisp light.
- **Auto-Contrast Guard:** Optional toggle in Popup & Options that detects hard-to-read text/links (`< 4.5:1`) and boosts lightness to WCAG AA while preserving hue.
- **Zero-Flash Loading:** Registers dynamic `document_start` preload scripts so saved sites stay dark from the very first paint while loading.
- **Flexible Site Rules, Modes & Tags:** Add or edit saved sites in Options for subdomains (`*.example.com`), paths (`/tag/*`), queries (`?tag=x`), and `#hash` fragments, choose per-site `Dynamic` or `Invert` mode, and organize sites with filterable tags.
- **Invert Fallback Mode:** Classic `invert(100%) hue-rotate(180deg)` mode with video-player container protection, Shadow DOM media support, and React-safe native Unicode emoji preservation for canvas/PDF edge cases.
- **Element Picker:** Pick specific elements on any page to override theme behavior, with on-demand override match counts in the popup.
> ⚠️ This extension inverts page colors. Some sites may display incorrectly. Use element overrides to fix specific issues.

---

For dark mode on Cloudflare error pages, see: https://gist.github.com/lnguyenhoang42/ffe5d4d96d14a4b39f3af5e134663d66
