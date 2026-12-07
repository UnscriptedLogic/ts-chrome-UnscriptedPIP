import { isYouTubeTab, sourceScript } from "../shared/chrome";
import { getElement } from "../shared/dom";
import type { PlayerSummary, PopupCommand, PopupResponse, PopupState } from "../shared/messages";
import type { PlayerStatus } from "../shared/source-player";
import { bindSettingsPanel } from "./settings-panel";

const button = getElement("#toggle-pip", HTMLButtonElement);
const collapse = getElement("#collapse-pip", HTMLButtonElement);
const main = getElement("main", HTMLElement);
const closeButton = getElement("#close-popup", HTMLButtonElement);
const addMulti = getElement("#add-multi", HTMLButtonElement);
const players = getElement("#players", HTMLUListElement);
const playbackStatus = getElement("#playback-status", HTMLParagraphElement);
const desktopStatus = getElement("#desktop-status", HTMLParagraphElement);
const desktopPort = chrome.runtime.connect({ name: "pip-popup" });

let tabId: number | undefined;
let openPlayers: PlayerSummary[] = [];
let openingMulti = false;

function closePopup() {
  if (main.inert) return;
  main.inert = true;
  main.classList.add("is-closing");
  Promise.allSettled(main.getAnimations().map((animation) => animation.finished)).then(() =>
    window.close(),
  );
}

closeButton.addEventListener("click", closePopup);
collapse.addEventListener("click", () => {
  void chrome.runtime
    .sendMessage({ type: "collapseNative" } satisfies PopupCommand)
    .catch(() => {});
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !(event.target instanceof HTMLSelectElement)) {
    event.preventDefault();
    closePopup();
  }
});

desktopPort.onMessage.addListener(
  ({ status, canCollapseNative, players: sessions }: PopupState) => {
    desktopStatus.textContent = status;
    collapse.disabled = !canCollapseNative;
    openPlayers = sessions;
    players.hidden = sessions.length === 0;
    players.replaceChildren(
      ...sessions.map((session) => {
        const row = document.createElement("li");
        const title = document.createElement("span");
        title.textContent = session.ready ? session.title : `${session.title} (opening)`;
        title.title = session.title;
        row.append(title);
        for (const [label, type] of [
          ["Focus", "focusMulti"],
          ["♫", "collapseMulti"],
          ["Close", "closeMulti"],
        ] as const) {
          const action = document.createElement("button");
          action.type = "button";
          action.textContent = label;
          const actionLabel = type === "collapseMulti" ? "Collapse" : label;
          action.setAttribute("aria-label", `${actionLabel} ${session.title}`);
          if (type === "collapseMulti") action.title = "Collapse to music icon";
          action.disabled =
            (type === "focusMulti" && !session.ready) ||
            (type === "collapseMulti" && !session.canCollapse);
          action.onclick = () =>
            void chrome.runtime
              .sendMessage({ type, id: session.id } satisfies PopupCommand)
              .catch(() => {});
          row.append(action);
        }
        return row;
      }),
    );
    updateMultiButton();
  },
);
desktopPort.onDisconnect.addListener(() => {
  collapse.disabled = true;
  if (chrome.runtime.lastError)
    desktopStatus.textContent = "Reload the extension and reopen this popup.";
});

function setButton(open: boolean) {
  button.textContent = open ? "Close PiP" : "Open PiP";
}

function updateMultiButton() {
  addMulti.disabled = !tabId || openingMulti;
  addMulti.textContent = openPlayers.some((session) => session.tabId === tabId)
    ? "Focus Multi PiP player"
    : "Add to Multi PiP";
}

async function preparePlayer() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !isYouTubeTab(tab.url)) {
    playbackStatus.textContent = "Open a YouTube video to use PiP.";
    return;
  }
  tabId = tab.id;
  const [{ result }] = await chrome.scripting.executeScript<[], PlayerStatus | undefined>({
    target: { tabId },
    files: [sourceScript],
  });
  if (!result) throw new Error("PiP source did not respond.");
  setButton(result.open);
  button.disabled = false;
  updateMultiButton();
}

addMulti.addEventListener("click", async () => {
  if (tabId === undefined) return;
  openingMulti = true;
  updateMultiButton();
  playbackStatus.textContent = "";
  try {
    const response: PopupResponse | undefined = await chrome.runtime.sendMessage({
      type: "startMulti",
      tabId,
    } satisfies PopupCommand);
    playbackStatus.textContent = response?.error ?? "";
  } catch {
    playbackStatus.textContent = "Could not open Multi PiP.";
  } finally {
    openingMulti = false;
    updateMultiButton();
  }
});

button.addEventListener("click", async () => {
  if (tabId === undefined) return;
  button.disabled = true;
  playbackStatus.textContent = "";
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: async () => globalThis.unscriptedPipPlayer?.toggle(),
    });
    if (!result) throw new Error("PiP source did not respond.");
    setButton(result.open);
    playbackStatus.textContent = result.error ?? "";
    if (result.usePageButton) closePopup();
  } catch {
    playbackStatus.textContent = "Reopen this popup from your YouTube tab.";
  } finally {
    button.disabled = false;
  }
});

bindSettingsPanel((message) => {
  desktopStatus.textContent = message;
});

preparePlayer().catch(() => {
  playbackStatus.textContent = "Reload the YouTube page and try again.";
});
