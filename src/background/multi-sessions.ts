import { errorMessage, isYouTubeTab, post } from "../shared/chrome";
import type { PlayerEvent, SourceEvent } from "../shared/messages";
import { collapseWindow, stopVisualizerClock, type DesktopHandlers } from "./desktop";
import type { MultiSession } from "./session";

interface MultiDependencies {
  showStatus(detail: string): void;
  changed(): void;
  updateWindow(session: MultiSession): void;
  connectDesktop(session: MultiSession, handlers: DesktopHandlers): void;
}

const playerUrl = chrome.runtime.getURL("multi-player.html");

export function createMultiSessions({
  showStatus,
  changed,
  updateWindow,
  connectDesktop,
}: MultiDependencies) {
  const sessions = new Map<string, MultiSession>();
  const sessionsByTab = new Map<number, MultiSession>();

  function close(session: MultiSession, error?: string) {
    if (!sessions.delete(session.id)) return;
    sessionsByTab.delete(session.tabId);
    clearTimeout(session.timeout);
    stopVisualizerClock(session);
    session.host?.disconnect();
    session.videoPort?.disconnect();
    session.playerPort?.disconnect();
    if (session.windowId !== undefined)
      void chrome.windows.remove(session.windowId).catch(() => {});
    changed();
    if (error) showStatus(error);
  }

  function ready(session: MultiSession) {
    if (!session.captureReady || !session.desktopReady) return;
    clearTimeout(session.timeout);
    session.ready = true;
    post(session.playerPort, { type: "ready" });
    changed();
  }

  async function start(tabId: number) {
    const tab = await chrome.tabs.get(tabId);
    if (!isYouTubeTab(tab.url)) {
      throw new Error("Open a YouTube video to add it to Multi PiP.");
    }
    const existing = sessionsByTab.get(tabId);
    if (existing) {
      if (existing.windowId !== undefined)
        await chrome.windows.update(existing.windowId, { focused: true });
      return;
    }
    const session: MultiSession = {
      id: crypto.randomUUID().replaceAll("-", ""),
      tabId,
      title: tab.title || "YouTube",
      tabMuted: tab.mutedInfo?.muted,
      opacity: null,
    };
    sessions.set(session.id, session);
    sessionsByTab.set(tabId, session);
    session.timeout = setTimeout(
      () => close(session, "The Multi PiP player did not finish opening."),
      12000,
    );
    changed();
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        func: (id: string) => globalThis.unscriptedPipPlayer?.startMulti(id),
        args: [session.id],
      });
      if (!result?.started)
        throw new Error(result?.error || "Reload the YouTube tab and try again.");
      if (!sessions.has(session.id)) return;
      const window = await chrome.windows.create({
        url: "about:blank",
        type: "popup",
        focused: false,
        width: 440,
        height: 310,
      });
      if (!sessions.has(session.id)) {
        if (window?.id !== undefined) await chrome.windows.remove(window.id);
        return;
      }
      if (window?.id === undefined) throw new Error("Chrome did not open the Multi PiP window.");
      session.windowId = window.id;
      const playerTabId = window.tabs?.[0]?.id;
      if (playerTabId === undefined)
        throw new Error("Chrome did not open the Multi PiP player tab.");
      session.playerTabId = playerTabId;
      await chrome.tabs.update(session.playerTabId, { url: `${playerUrl}#${session.id}` });
    } catch (error) {
      close(session);
      throw error;
    }
  }

  function connect(port: chrome.runtime.Port) {
    const match = /^(multi-source|multi-player):([0-9a-f]{32})$/.exec(port.name);
    if (!match) return false;
    const [, kind, id] = match;
    const session = sessions.get(id);
    const source = kind === "multi-source";
    if (
      !session ||
      port.sender?.frameId !== 0 ||
      (source
        ? port.sender.tab?.id !== session.tabId || session.videoPort
        : port.sender.tab?.id !== session.playerTabId ||
          port.sender.url !== `${playerUrl}#${id}` ||
          session.playerPort)
    ) {
      port.disconnect();
      return true;
    }
    port.onDisconnect.addListener(() => close(session));
    if (source) {
      session.videoPort = port;
      port.onMessage.addListener((message: SourceEvent) => {
        if (message.type !== "sourceState") return;
        session.sourceState = message;
        post(session.playerPort, message);
      });
      changed();
    } else {
      session.playerPort = port;
      post(port, session.sourceState);
      port.onMessage.addListener((message: PlayerEvent) => void onPlayerMessage(session, message));
    }
    return true;
  }

  async function onPlayerMessage(session: MultiSession, message: PlayerEvent) {
    if (!sessions.has(session.id)) return;
    try {
      switch (message.type) {
        case "startCapture": {
          if (session.captureRequested) return;
          session.captureRequested = true;
          const id = await chrome.tabCapture.getMediaStreamId({
            targetTabId: session.tabId,
            consumerTabId: session.playerTabId,
          });
          post(session.playerPort, { type: "capture", id });
          if (!sessions.has(session.id)) return;
          connectDesktop(session, {
            ready: () => {
              session.desktopReady = true;
              ready(session);
            },
            failure: (detail) => close(session, detail),
          });
          break;
        }
        case "capturing":
          session.captureReady = true;
          ready(session);
          break;
        case "error":
          close(
            session,
            "The video could not be captured. Keep its YouTube tab open and try again.",
          );
          break;
        case "playback":
          post(session.videoPort, { type: "playback" });
          break;
        case "collapse":
          if (session.ready) collapseWindow(session);
          break;
        case "mute":
          if (typeof message.muted === "boolean") post(session.videoPort, message);
          break;
        case "opacity":
          if (Number.isInteger(message.value) && message.value >= 20 && message.value <= 100) {
            session.opacity = message.value;
            updateWindow(session);
          }
          break;
        case "source": {
          const tab = await chrome.tabs.update(session.tabId, { active: true });
          if (tab) await chrome.windows.update(tab.windowId, { focused: true });
          break;
        }
      }
    } catch (error) {
      close(session, errorMessage(error, "Could not start Multi PiP."));
    }
  }

  return { sessions, start, connect, close };
}
