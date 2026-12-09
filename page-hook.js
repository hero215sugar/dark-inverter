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
  const scheduleTimeout = setTimeout;
  const defer = typeof queueMicrotask === "function" ? queueMicrotask : (fn) => Promise.resolve().then(fn);

  // Lets the content script tell "hook installed, page quiet" from "no hook", so it can slow its
  // fallback stylesheet poll. Answers synchronously and carries no data.
  try {
    doc.addEventListener(
      "dark-inverter:ping",
      () => {
        try {
          dispatch.call(doc, new EventCtor("dark-inverter:pong"));
        } catch {
          // Ignore
        }
      },
      true
    );
  } catch {
    // Ignore
  }

  let sheetsQueued = false;
  function notifySheets() {
    if (sheetsQueued) return;
    sheetsQueued = true;
    try {
      scheduleTimeout(() => {
        sheetsQueued = false;
        try {
          dispatch.call(doc, new EventCtor(SHEETS_EVENT));
        } catch {
          // Ignore
        }
      }, 30);
    } catch {
      sheetsQueued = false;
    }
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

  /** Wraps a method with a Proxy (keeps name and length) that notifies after it ran. */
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

  const ARRAY_MUTATORS = new Set(["push", "unshift", "splice", "pop", "shift", "reverse", "sort", "copyWithin", "fill"]);
  const observedArrays = new WeakMap();

  function observeAdoptedArray(arr, owner, after) {
    if (!arr || (typeof arr !== "object" && typeof arr !== "function")) return arr;
    let proxy = observedArrays.get(arr);
    if (proxy) return proxy;
    try {
      proxy = new Proxy(arr, {
        get(target, prop, receiver) {
          const val = Reflect.get(target, prop, target);
          if (typeof val === "function" && ARRAY_MUTATORS.has(prop)) {
            return function (...args) {
              const out = Reflect.apply(val, target, args);
              try {
                after(owner);
              } catch {
                // Ignore
              }
              return out;
            };
          }
          return typeof val === "function" ? val.bind(target) : val;
        },
        set(target, prop, value) {
          const ok = Reflect.set(target, prop, value, target);
          try {
            after(owner);
          } catch {
            // Ignore
          }
          return ok;
        },
      });
      observedArrays.set(arr, proxy);
      return proxy;
    } catch {
      return arr;
    }
  }

  function wrapAdoptedProperty(proto, after) {
    try {
      const desc = Object.getOwnPropertyDescriptor(proto, "adoptedStyleSheets");
      if (!desc) return;
      const nextDesc = { ...desc };
      if (typeof desc.set === "function") {
        nextDesc.set = new Proxy(desc.set, {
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
      }
      if (typeof desc.get === "function") {
        nextDesc.get = new Proxy(desc.get, {
          apply(target, thisArg, args) {
            const arr = Reflect.apply(target, thisArg, args);
            return observeAdoptedArray(arr, thisArg, after);
          },
        });
      }
      Object.defineProperty(proto, "adoptedStyleSheets", nextDesc);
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
    // replace() is async: notify once the new rules are in (never leak rejections into page)
    wrapMethod(proto, "replace", (sheet, result) => {
      notifySheets();
      if (result && typeof result.then === "function") {
        result.then(
          () => {
            try {
              notifySheets();
            } catch {
              // Ignore
            }
          },
          () => {}
        );
      }
    });
  }

  if (typeof Document === "function") wrapAdoptedProperty(Document.prototype, notifySheets);
  if (typeof ShadowRoot === "function") {
    wrapAdoptedProperty(ShadowRoot.prototype, (sr) => {
      notifySheets();
      if (sr && sr.host) notifyShadow(sr.host);
    });
  }
})();
