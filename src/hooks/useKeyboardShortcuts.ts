"use client";

import { useEffect } from "react";

/**
 * Custom hook to handle global keyboard shortcuts.
 * Supports Cmd/Ctrl + Key.
 */
export function useKeyboardShortcuts() {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;

      if (isCmdOrCtrl) {
        switch (e.key.toLowerCase()) {
          case "o":
            e.preventDefault();
            // Trigger file open if there's a visible drop zone or input
            const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
            if (fileInput) fileInput.click();
            break;
          case "s":
            e.preventDefault();
            // Trigger the main action button (Generate/Export)
            const mainBtn = document.querySelector('.m3-btn-primary') as HTMLButtonElement;
            if (mainBtn && !mainBtn.disabled) mainBtn.click();
            break;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
