import type { PortMessage } from "./messages";

export const sourceScript = "extension-js/video.js";

export function isYouTubeTab(url?: string): boolean {
  return /^https:\/\/(www\.|m\.)?youtube\.com\//.test(url ?? "");
}

export function post(port: chrome.runtime.Port | undefined, message?: PortMessage): void {
  if (!port || !message) return;
  try {
    port.postMessage(message);
  } catch {
    // The receiving context may have already closed.
  }
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
