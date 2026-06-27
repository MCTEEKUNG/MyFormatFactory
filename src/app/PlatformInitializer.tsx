"use client";

import { useEffect } from "react";
import { getPlatform, isStandalone } from "@/lib/platform";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";

export default function PlatformInitializer() {
  useKeyboardShortcuts();
  useEffect(() => {
    // 1. Apply platform classes to html tag
    const platform = getPlatform();
    const html = document.documentElement;

    if (platform !== "unknown") {
      html.classList.add(`platform-${platform}`);
    }

    if (isStandalone()) {
      html.classList.add("standalone-mode");
    }

    // 2. Register Service Worker (not in Electron — custom protocol handles caching)
    const isElectron = !!window.electron?.isElectron;
    if ("serviceWorker" in navigator && !isElectron) {
      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("/service-worker.js")
          .then((registration) => {
            console.log("SW registered: ", registration);
          })
          .catch((registrationError) => {
            console.log("SW registration failed: ", registrationError);
          });
      });
    }
  }, []);

  return null;
}
