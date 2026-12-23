"use client";

import { useEffect } from "react";

/** Registers /sw.js in production only (dev keeps full control of caching). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Registration failures (old browser, blocked) must never break the page.
    });
  }, []);
  return null;
}
