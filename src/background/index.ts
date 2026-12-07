import { errorMessage, isYouTubeTab, post } from "../shared/chrome";
import type { PopupCommand, PopupResponse, PopupState } from "../shared/messages";
import { defaults, readSettings, type Settings } from "../shared/settings";
import { createAudioMonitor } from "./audio";
import {
  attachDesktop,
  collapseWindow,
  connectDesktopSource,
  sendDesktopTitle,
  sendWindowSettings,
  stopVisualizerClock,
  syncVisualizer,
  type DesktopHandlers,
} from "./desktop";
import { createMultiSessions } from "./multi-sessions";
import type { NativeSession, PipSession } from "./session";

const popupUrl = chrome.runtime.getURL("popup.html");
const popupPorts = new Set<chrome.runtime.Port>();
let nativeSession: NativeSession | undefined;
let settings: Settings = defaults;
let settingsRevision = 0;
let status = "";

const multi = createMultiSessions({
  showStatus,
  changed: sessionsChanged,
  updateWindow,
  connectDesktop,
});
const audio = createAudioMonitor(allSessions, settings);

function broadcast() {
  const state: PopupState = {
    status,
    canCollapseNative: Boolean(nativeSession?.supportsCollapse),
    players: [...multi.sessions.values()].map(({ id, tabId, title, ready, supportsCollapse }) => ({
      id,
      tabId,
      title,
      ready: Boolean(ready),
      canCollapse: Boolean(ready && supportsCollapse),
    })),
  };
  for (const popup of popupPorts) post(popup, state);
}

function showStatus(detail: string) {
  status = detail;
  broadcast();
}

function allSessions(): PipSession[] {
  return nativeSession ? [nativeSession, ...multi.sessions.values()] : [...multi.sessions.values()];
}

function updateWindow(session: PipSession) {
  sendWindowSettings(session, settings);
  syncVisualizer(session, settings);
}

function sessionsChanged() {
  broadcast();
  void audio.sampleTabs();
}

function connectDesktop(session: PipSession, handlers?: DesktopHandlers) {
  const isActive = () =>
    session.id ? multi.sessions.get(session.id) === session : nativeSession === session;
  attachDesktop(session, isActive, showStatus, () => syncVisualizer(session, settings), handlers);
  updateWindow(session);
  sendDesktopTitle(session);
}

function endNative(session: NativeSession) {
  if (nativeSession !== session) return;
  nativeSession = undefined;
  stopVisualizerClock(session);
  post(session.videoPort, { type: "visualizerMode", style: "Off" });
  session.host?.disconnect();
  showStatus("");
  sessionsChanged();
}

async function refreshSettings() {
  const revision = ++settingsRevision;
  const next = await readSettings();
  if (revision !== settingsRevision) return;
  settings = next;
  for (const session of allSessions()) updateWindow(session);
  audio.updateSettings(settings);
  sessionsChanged();
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === "pip-popup" && port.sender?.url === popupUrl) {
    popupPorts.add(port);
    broadcast();
    port.onDisconnect.addListener(() => popupPorts.delete(port));
    return;
  }

  if (multi.connect(port)) {
    const source = [...multi.sessions.values()].find(({ videoPort }) => videoPort === port);
    if (source) {
      audio.connectSource(port);
      connectDesktopSource(source, () => settings);
    }
    return;
  }

  const tabId = port.sender?.tab?.id;
  if (
    port.name !== "pip-video" ||
    typeof tabId !== "number" ||
    !Number.isInteger(tabId) ||
    port.sender?.frameId !== 0 ||
    !isYouTubeTab(port.sender.url)
  )
    return;

  if (nativeSession) endNative(nativeSession);
  const session: NativeSession = {
    videoPort: port,
    tabId,
    title: port.sender?.tab?.title || "YouTube",
    tabMuted: port.sender?.tab?.mutedInfo?.muted,
  };
  nativeSession = session;
  connectDesktopSource(session, () => settings);
  port.onDisconnect.addListener(() => endNative(session));
  showStatus("Connecting desktop controls…");
  try {
    connectDesktop(session);
  } catch {
    showStatus("The Windows companion could not start.");
  }
  audio.connectSource(port);
  sessionsChanged();
});

chrome.runtime.onMessage.addListener(
  (message: PopupCommand, sender, respond: (response: PopupResponse) => void) => {
    if (sender.url !== popupUrl) return;
    if (message.type === "startMulti") {
      if (!Number.isInteger(message.tabId)) return;
      if (nativeSession?.tabId === message.tabId) {
        respond({ error: "Close native PiP for this tab first." });
        return;
      }
      showStatus("");
      multi.start(message.tabId).then(
        () => respond({}),
        (error: unknown) => respond({ error: errorMessage(error, "Could not open Multi PiP.") }),
      );
      return true;
    }
    if (message.type === "collapseNative") {
      collapseWindow(nativeSession);
      return;
    }
    const session = multi.sessions.get(message.id);
    if (!session) return;
    if (message.type === "focusMulti" && session.windowId !== undefined) {
      chrome.windows.update(session.windowId, { focused: true }).catch(() => multi.close(session));
    } else if (message.type === "closeMulti") {
      multi.close(session);
    } else if (message.type === "collapseMulti" && session.ready) {
      collapseWindow(session);
    }
  },
);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.keys(defaults).some((key) => key in changes)) {
    refreshSettings().catch(() => showStatus("Could not read PiP settings."));
  }
});

chrome.tabs.onUpdated.addListener((tabId, changes, tab) => {
  for (const session of multi.sessions.values()) {
    if (session.tabId !== tabId || changes.url === undefined) continue;
    // A YouTube playlist swaps videos in place. Full navigation disconnects the source port.
    if (
      !isYouTubeTab(changes.url) ||
      !/^\/(watch$|shorts\/|live\/)/.test(new URL(changes.url).pathname)
    )
      multi.close(session);
  }
  if (changes.title !== undefined || changes.mutedInfo !== undefined) {
    const session = allSessions().find((candidate) => candidate.tabId === tabId);
    if (session && changes.title !== undefined && session.title !== changes.title) {
      session.title = changes.title;
      sendDesktopTitle(session);
      if (session.id) broadcast();
    }
    if (session && changes.mutedInfo !== undefined) {
      session.tabMuted = changes.mutedInfo.muted;
      syncVisualizer(session, settings);
    }
  }
  if ("audible" in changes || "mutedInfo" in changes || ("url" in changes && tab.audible))
    void audio.sampleTabs();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (nativeSession?.tabId === tabId) endNative(nativeSession);
  for (const session of multi.sessions.values()) {
    if (session.tabId === tabId || session.playerTabId === tabId) multi.close(session);
  }
  void audio.sampleTabs();
});

chrome.windows.onRemoved.addListener((id) => {
  for (const session of multi.sessions.values()) {
    if (session.windowId === id) multi.close(session);
  }
});

refreshSettings().catch(() => showStatus("Could not read PiP settings."));
