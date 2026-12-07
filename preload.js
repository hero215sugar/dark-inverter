// preload.js — Synchronous document_start loading shield before first paint to prevent white flash.
if (window === window.top && document.documentElement) {
  document.documentElement.setAttribute("data-dark-inverter-preload", "on");
}
