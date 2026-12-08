// page-hook.js — Runs in the page's MAIN world at document_start on saved sites. It only *notifies*
// the extension's isolated content script that styles changed in ways DOM mutations cannot reveal:
// CSSOM rule edits (CSS-in-JS insertRule), constructed/adopted stylesheets, and new shadow roots.
// Events carry no data, every patch calls the original first, and no patch can throw into page code.
(function () {
  "use strict";

  if (window !== window.top) return;
  const FLAG = Symbol.for("dark-inverter.page-hook");
  if (window[FLAG]) return;
  try {
    Object.defineProperty(window, FLAG, { value: true });
  } catch {
    return;
  }

  const SHEETS_EVENT = "dark-inverter:sheets";
  const SHADOW_EVENT = "dark-inverter:shadow";
  const doc = document;
  const dispatch = EventTarget.prototype.dispatchEvent;
  const EventCtor = Event;
  const defer = typeof queueMicrotask === "function" ? queueMicrotask : (fn) => Promise.resolve().then(fn);

  let sheetsQueued = false;
  function notifySheets() {
    if (sheetsQueued) return;
    sheetsQueued = true;
    setTimeout(() => {
      sheetsQueued = false;
      try {
        dispatch.call(doc, new EventCtor(SHEETS_EVENT));
      } catch {
        // Ignore
      }
    }, 30);
  }

  function notifyShadow(host) {
    defer(() => {
      try {
        // Composed + bubbling: a listener on document receives it retargeted to the outermost host
        dispatch.call(host, new EventCtor(SHADOW_EVENT, { bubbles: true, composed: true }));
      } catch {
        // Ignore
      }
    });
  }

  /** Wraps a method with a Proxy (keeps name, length and native toString) that notifies after it ran. */
  function wrapMethod(proto, name, after) {
    try {
      const desc = Object.getOwnPropertyDescriptor(proto, name);
      if (!desc || typeof desc.value !== "function") return;
      const original = desc.value;
      const wrapped = new Proxy(original, {
        apply(target, thisArg, args) {
          const result = Reflect.apply(target, thisArg, args);
          try {
            after(thisArg, result);
          } catch {
            // Never surface our errors to the page
          }
          return result;
        },
      });
      Object.defineProperty(proto, name, { ...desc, value: wrapped });
    } catch {
      // Leave the original in place
    }
  }

  function wrapSetter(proto, name, after) {
    try {
      const desc = Object.getOwnPropertyDescriptor(proto, name);
      if (!desc || typeof desc.set !== "function") return;
      const wrappedSet = new Proxy(desc.set, {
        apply(target, thisArg, args) {
          const result = Reflect.apply(target, thisArg, args);
          try {
            after(thisArg);
          } catch {
            // Ignore
          }
          return result;
        },
      });
      Object.defineProperty(proto, name, { ...desc, set: wrappedSet });
    } catch {
      // Leave the original in place
    }
  }

  if (typeof Element === "function") {
    wrapMethod(Element.prototype, "attachShadow", (host) => notifyShadow(host));
  }

  if (typeof CSSStyleSheet === "function") {
    const proto = CSSStyleSheet.prototype;
    for (const name of ["insertRule", "deleteRule", "addRule", "removeRule", "replaceSync"]) {
      wrapMethod(proto, name, notifySheets);
    }
    // replace() is async: notify once the new rules are in
    wrapMethod(proto, "replace", (sheet, result) => {
      notifySheets();
      if (result && typeof result.then === "function") result.then(notifySheets, () => {});
    });
  }

  if (typeof Document === "function") wrapSetter(Document.prototype, "adoptedStyleSheets", notifySheets);
  if (typeof ShadowRoot === "function") wrapSetter(ShadowRoot.prototype, "adoptedStyleSheets", notifySheets);
})();
