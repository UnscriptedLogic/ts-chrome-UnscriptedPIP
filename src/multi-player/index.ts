import { post } from "../shared/chrome";
import { getElement } from "../shared/dom";
import type { PlayerCommand, VideoCrop } from "../shared/messages";
import { createTabCapture } from "./capture";

const id = location.hash.slice(1);
const stage = getElement("#stage", HTMLElement);
const frame = getElement("#frame", HTMLDivElement);
const video = getElement("#video", HTMLVideoElement);
const status = getElement("#status", HTMLParagraphElement);
const playback = getElement("#playback", HTMLButtonElement);
const mute = getElement("#mute", HTMLButtonElement);
const collapse = getElement("#collapse", HTMLButtonElement);
const opacity = getElement("#opacity", HTMLInputElement);
const opacityValue = getElement("#opacity-value", HTMLOutputElement);
let crop: VideoCrop | null = null;
let ready = false;

if (!/^[0-9a-f]{32}$/.test(id)) {
  status.textContent = "Open Multi PiP from the extension popup.";
} else {
  document.title = `UnscriptedPIP [${id}]`;
  const port = chrome.runtime.connect({ name: `multi-player:${id}` });
  const capture = createTabCapture(video, () => post(port, { type: "error" }));
  const resizeObserver = new ResizeObserver(layoutVideo);
  resizeObserver.observe(stage);
  video.addEventListener("resize", layoutVideo);

  function dispose() {
    capture.dispose();
    resizeObserver.disconnect();
    video.removeEventListener("resize", layoutVideo);
  }

  port.onDisconnect.addListener(async () => {
    dispose();
    void chrome.runtime.lastError;
    const window = await chrome.windows.getCurrent();
    if (window.id !== undefined) await chrome.windows.remove(window.id).catch(() => {});
  });
  port.onMessage.addListener(async (message: PlayerCommand) => {
    switch (message.type) {
      case "capture": {
        const result = await capture.start(message.id);
        if (result !== "closed") post(port, { type: result });
        break;
      }
      case "ready":
        ready = true;
        layoutVideo();
        break;
      case "collapseAvailable":
        collapse.hidden = false;
        break;
      case "sourceState":
        crop = message.crop;
        playback.disabled = mute.disabled = false;
        playback.textContent = message.paused ? "Play" : "Pause";
        mute.textContent = message.muted ? "Unmute" : "Mute";
        mute.dataset.muted = String(message.muted);
        layoutVideo();
        break;
      case "windowSettings":
        if (opacity.matches(":active")) break;
        opacity.value = String(message.opacity);
        showOpacity();
        break;
    }
  });
  playback.addEventListener("click", () => post(port, { type: "playback" }));
  collapse.addEventListener("click", () => post(port, { type: "collapse" }));
  mute.addEventListener("click", () =>
    post(port, { type: "mute", muted: mute.dataset.muted !== "true" }),
  );
  getElement("#source", HTMLButtonElement).addEventListener("click", () =>
    post(port, { type: "source" }),
  );
  opacity.addEventListener("input", () => {
    showOpacity();
    post(port, { type: "opacity", value: opacity.valueAsNumber });
  });
  window.addEventListener("pagehide", dispose);
  post(port, { type: "startCapture" });
}

function showOpacity() {
  opacityValue.value = `${opacity.value}%`;
}

function layoutVideo() {
  if (!ready || !crop || crop.width <= 0 || crop.height <= 0 || !video.videoWidth) {
    frame.hidden = true;
    status.hidden = false;
    status.textContent = ready
      ? "Scroll the source tab until the video is fully visible."
      : "Opening video…";
    return;
  }
  frame.hidden = false;
  status.hidden = true;
  const ratio = (crop.width * video.videoWidth) / (crop.height * video.videoHeight);
  const width = Math.min(stage.clientWidth, stage.clientHeight * ratio);
  frame.style.width = `${width}px`;
  frame.style.height = `${width / ratio}px`;
  video.style.width = `${100 / crop.width}%`;
  video.style.height = `${100 / crop.height}%`;
  video.style.left = `${(-100 * crop.x) / crop.width}%`;
  video.style.top = `${(-100 * crop.y) / crop.height}%`;
}
