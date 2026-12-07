import { errorMessage, isYouTubeTab, post } from "../shared/chrome";
import type { PopupCommand, PopupResponse, PopupState } from "../shared/messages";
import { defaults, readSettings, type Settings } from "../shared/settings";
import { createAudioMonitor } from "./audio";
import { attachDesktop, sendWindowSettings, type DesktopHandlers } from "./desktop";
import { createMultiSessions } from "./multi-sessions";
import type { NativeSession, PipSession } from "./session";

const popupUrl = chrome.runtime.getURL("popup.html");
const popupPorts = new Set<chrome.runtime.Port>();
let nativeSession: NativeSession | undefined;
let settings: Settings = defaults;
let settingsRevision = 0;
let status = "";

const multi = createMultiSessions({ showStatus, changed: sessionsChanged, connectDesktop });
const audio = createAudioMonitor(allSessions, settings);

function broadcast() {
  const state: PopupState = {
    status,
    players: [...multi.sessions.values()].map(({ id, tabId, title, ready }) => ({
      id,
      tabId,
      title,
      ready: Boolean(ready),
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
  const peerId = session.id
    ? [...multi.sessions.keys()].find((id) => id !== session.id)
    : undefined;
  sendWindowSettings(session, settings, peerId);
}

function sessionsChanged() {
  broadcast();
  for (const session of allSessions()) updateWindow(session);
  void audio.sampleTabs();
}

function connectDesktop(session: PipSession, handlers?: DesktopHandlers) {
  const isActive = () =>
    session.id ? multi.sessions.get(session.id) === session : nativeSession === session;
  attachDesktop(session, isActive, showStatus, handlers);
  updateWindow(session);
}

function endNative(session: NativeSession) {
  if (nativeSession !== session) return;
  nativeSession = undefined;
  session.host?.disconnect();
  showStatus("");
  sessionsChanged();
}

async function refreshSettings() {
  const revision = ++settingsRevision;
  const next = await readSettings();
  if (revision !== settingsRevision) return;
  settings = next;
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
    if ([...multi.sessions.values()].some(({ videoPort }) => videoPort === port))
      audio.connectSource(port);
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
  const session: NativeSession = { videoPort: port, tabId };
  nativeSession = session;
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
    const session = multi.sessions.get(message.id);
    if (!session) return;
    if (message.type === "focusMulti" && session.windowId !== undefined) {
      chrome.windows.update(session.windowId, { focused: true }).catch(() => multi.close(session));
    } else if (message.type === "closeMulti") {
      multi.close(session);
    }
  },
);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.keys(defaults).some((key) => key in changes)) {
    refreshSettings().catch(() => showStatus("Could not read PiP settings."));
  }
});

chrome.tabs.onUpdated.addListener((tabId, changes) => {
  for (const session of multi.sessions.values()) {
    if (session.tabId === tabId && (changes.status === "loading" || changes.url))
      multi.close(session);
  }
  if ("audible" in changes || "mutedInfo" in changes) void audio.sampleTabs();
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
