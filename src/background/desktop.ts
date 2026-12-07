import { post } from "../shared/chrome";
import { visualizerSampleCount, type DesktopEvent, type SourceEvent } from "../shared/messages";
import type { Settings } from "../shared/settings";
import type { PipSession } from "./session";

export interface DesktopHandlers {
  ready(): void;
  failure(detail: string): void;
}

export function collapseWindow(session: PipSession | undefined) {
  if (session?.supportsCollapse) post(session.host, { type: "collapse" });
}

export function sendDesktopTitle(session: PipSession) {
  const title = session.title
    .replace(/\s+-\s+YouTube$/i, "")
    .trim()
    .slice(0, 320);
  post(session.host, { type: "title", title: title || "YouTube" });
}

export function sendWindowSettings(session: PipSession, settings: Settings) {
  const { opacity, hoverOpaque, dodge, duration, easing } = settings;
  const windowOpacity = session.id ? (session.opacity ?? opacity) : opacity;
  post(session.host, {
    type: "settings",
    opacity: windowOpacity,
    hoverOpaque,
    dodge,
    duration,
    easing,
    playerId: session.id,
    visualizerStyle: settings.visualizerEnabled ? settings.visualizerStyle : "Off",
    visualizerColorMode: settings.visualizerColorMode,
    visualizerColorStart: settings.visualizerColorStart,
    visualizerColorEnd: settings.visualizerColorEnd,
  });
  post(session.playerPort, { type: "windowSettings", opacity: windowOpacity, dodge });
}

export function syncVisualizer(session: PipSession, settings: Settings) {
  const port = session.videoPort;
  if (!port) return;
  const style =
    session.supportsVisualizer && settings.visualizerEnabled && !session.tabMuted
      ? settings.visualizerStyle
      : "Off";
  post(port, { type: "visualizerMode", style, sensitivity: settings.visualizerSensitivity });
  if (style === "Off") stopVisualizerClock(session);
  else if (session.visualizerTimer === undefined) {
    // Source tabs may be hidden while their PiP players are visible.
    session.visualizerTimer = setInterval(() => post(port, { type: "visualizerTick" }), 34);
  }
}

export function stopVisualizerClock(session: PipSession) {
  clearInterval(session.visualizerTimer);
  session.visualizerTimer = undefined;
}

export function connectDesktopSource(session: PipSession, settings: () => Settings) {
  session.videoPort?.onDisconnect.addListener(() => stopVisualizerClock(session));
  session.videoPort?.onMessage.addListener((event: SourceEvent) => {
    if (event.type === "compactPlayback") {
      post(session.host, event);
      return;
    }
    if (event.type !== "visualizerFrame" || !session.supportsVisualizer || session.tabMuted) return;
    const current = settings();
    if (
      !current.visualizerEnabled ||
      event.style !== current.visualizerStyle ||
      !Array.isArray(event.samples) ||
      (event.samples.length !== 0 && event.samples.length !== visualizerSampleCount) ||
      !event.samples.every((sample) => Number.isInteger(sample) && sample >= 0 && sample <= 255)
    )
      return;
    post(session.host, event);
  });
}

export function attachDesktop(
  session: PipSession,
  isActive: () => boolean,
  showStatus: (detail: string) => void,
  visualizerReady: () => void,
  handlers?: DesktopHandlers,
) {
  const host = chrome.runtime.connectNative("com.unscriptedlogic.pip");
  session.host = host;
  host.onMessage.addListener((message: DesktopEvent) => {
    if (!isActive()) return;
    switch (message.type) {
      case "ready":
        session.supportsCollapse = message.supportsCollapse === true;
        session.supportsVisualizer = message.supportsVisualizer === true;
        visualizerReady();
        if (session.supportsCollapse) post(session.playerPort, { type: "collapseAvailable" });
        if (handlers) handlers.ready();
        else showStatus("Desktop controls connected.");
        break;
      case "error":
        if (session.id && !session.desktopReady && handlers) handlers.failure(message.detail);
        else showStatus(message.detail);
        break;
      case "compactVisibility":
      case "compactAction":
        post(session.videoPort, message);
        break;
      case "opacityChanged":
        if (
          !session.id &&
          Number.isInteger(message.opacity) &&
          message.opacity >= 20 &&
          message.opacity <= 100
        ) {
          chrome.storage.local
            .set({ opacity: message.opacity })
            .catch(() => showStatus("Could not save PiP opacity."));
        }
        break;
    }
  });
  host.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message ?? "";
    if (!isActive()) return;
    session.host = undefined;
    session.supportsCollapse = false;
    session.supportsVisualizer = false;
    visualizerReady();
    const detail = /not found|forbidden|not registered/i.test(error)
      ? "Install the Windows companion for Multi PiP and desktop controls."
      : "Windows companion disconnected. Reopen PiP to reconnect.";
    if (handlers) handlers.failure(detail);
    else showStatus(detail);
  });
}
