"use client";

import { useEffect } from "react";

/**
 * Registers the offline app-shell service worker in production builds.
 * The game has no runtime API calls, so the worker can serve the whole
 * cockpit from cache after the first visit.
 */
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        /* Registration is best-effort; the game still runs online. */
      });
    };
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);
  return null;
}
