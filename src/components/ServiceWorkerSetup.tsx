"use client";

import { useEffect } from "react";

/**
 * In the Home Screen app, make sure the service worker is installed even before alerts are
 * turned on, so the app opens on the saved plane screen (public/open.html) instead of black.
 */
export function ServiceWorkerSetup() {
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (!standalone || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}
