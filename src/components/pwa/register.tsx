"use client";

import { useEffect } from "react";

/** Registers the service worker on HR pages (installable app, push, offline page). */
export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((e) => {
      console.warn("Service worker registration failed", e);
    });
  }, []);
  return null;
}
