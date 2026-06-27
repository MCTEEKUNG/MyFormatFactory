/**
 * Platform detection utility for cross-platform UI adjustments.
 * Detects Windows, macOS, and Linux.
 * In Electron the preload exposes window.electron.platform for accurate detection.
 */

export type Platform = "windows" | "mac" | "linux" | "unknown";

export function getPlatform(): Platform {
  if (typeof window === "undefined") return "unknown";

  // Electron preload exposes the real OS platform
  const electronPlatform = window.electron?.platform;
  if (electronPlatform) {
    if (electronPlatform === "win32") return "windows";
    if (electronPlatform === "darwin") return "mac";
    if (electronPlatform === "linux") return "linux";
  }

  // Fallback: user-agent detection (web / PWA)
  const userAgent = window.navigator.userAgent.toLowerCase();
  const platform = window.navigator.platform.toLowerCase();

  if (userAgent.includes("win") || platform.includes("win")) return "windows";
  if (userAgent.includes("mac") || platform.includes("mac")) return "mac";
  if (userAgent.includes("linux") || platform.includes("linux")) return "linux";

  return "unknown";
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (window.electron?.isElectron) return true;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true ||
    document.referrer.includes("android-app://")
  );
}
