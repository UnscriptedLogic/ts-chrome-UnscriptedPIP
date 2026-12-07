import { post } from "../shared/chrome";
import type { DesktopEvent } from "../shared/messages";
import type { Settings } from "../shared/settings";
import type { PipSession } from "./session";

export interface DesktopHandlers {
  ready(): void;
  failure(detail: string): void;
}

export function sendWindowSettings(session: PipSession, settings: Settings, peerId?: string) {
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
    peerId,
  });
  post(session.playerPort, { type: "windowSettings", opacity: windowOpacity, dodge });
}

export function attachDesktop(
  session: PipSession,
  isActive: () => boolean,
  showStatus: (detail: string) => void,
  handlers?: DesktopHandlers,
) {
  const host = chrome.runtime.connectNative("com.unscriptedlogic.pip");
  session.host = host;
  host.onMessage.addListener((message: DesktopEvent) => {
    if (!isActive()) return;
    switch (message.type) {
      case "ready":
        if (handlers) handlers.ready();
        else showStatus("Desktop controls connected.");
        break;
      case "error":
        if (session.id && !session.desktopReady && handlers) handlers.failure(message.detail);
        else showStatus(message.detail);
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
    const detail = /not found|forbidden|not registered/i.test(error)
      ? "Install the Windows companion for Multi PiP and desktop controls."
      : "Windows companion disconnected. Reopen PiP to reconnect.";
    if (handlers) handlers.failure(detail);
    else showStatus(detail);
  });
}
