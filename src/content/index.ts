import { post } from "../shared/chrome";
import type { SourceCommand } from "../shared/messages";
import type { PlayerStatus } from "../shared/source-player";
import { createAutoPause } from "./auto-pause";
import { createCompactPlayback } from "./compact-playback";
import { watchSource } from "./source-state";
import { createVisualizer } from "./visualizer";

function createSourcePlayer(version: string) {
  let active: { port: chrome.runtime.Port; multi: boolean; dispose: () => void } | undefined;
  let fallbackButton: HTMLButtonElement | undefined;

  function inspect(): PlayerStatus {
    return { open: Boolean(document.pictureInPictureElement) };
  }

  function restoreConnection(): PlayerStatus {
    const video = document.pictureInPictureElement;
    if (!active && video && video instanceof HTMLVideoElement) connectPlayer(video);
    return inspect();
  }

  function disconnectPlayer() {
    const session = active;
    active = undefined;
    session?.dispose();
  }

  function connectPlayer(video: HTMLVideoElement, multiId?: string) {
    disconnectPlayer();
    const port = chrome.runtime.connect({
      name: multiId ? `multi-source:${multiId}` : "pip-video",
    });
    const audio = createAutoPause(video, (message) => post(port, message));
    const visualizer = createVisualizer(video, (frame) => post(port, frame));
    const compactPlayback = createCompactPlayback(video, (state) => post(port, state));
    let watcher: ReturnType<typeof watchSource> | undefined;
    active = {
      port,
      multi: Boolean(multiId),
      dispose() {
        audio.dispose();
        visualizer.dispose();
        compactPlayback.dispose();
        watcher?.dispose();
        video.removeEventListener("leavepictureinpicture", disconnectPlayer);
        window.removeEventListener("pagehide", disconnectPlayer);
        port.disconnect();
      },
    };
    video.addEventListener("leavepictureinpicture", disconnectPlayer, { once: true });
    window.addEventListener("pagehide", disconnectPlayer, { once: true });
    port.onMessage.addListener((message: SourceCommand) => {
      if (active?.port !== port) return;
      if (message.type === "competingAudio") audio.updateCompetingAudio(message);
      if (message.type === "fadeProgress") audio.advanceFade(message);
      if (message.type === "visualizerMode")
        visualizer.setStyle(message.style, message.sensitivity);
      if (message.type === "visualizerTick") visualizer.sample();
      if (message.type === "compactVisibility") compactPlayback.watch(message.visible);
      if (message.type === "compactAction") compactPlayback.act(message.action);
      if (multiId && message.type === "playback") {
        if (video.paused) void video.play().catch(() => {});
        else video.pause();
      }
      if (multiId && message.type === "mute" && typeof message.muted === "boolean")
        video.muted = message.muted;
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (active?.port === port) disconnectPlayer();
    });
    if (multiId) {
      watcher = watchSource(video, (state) => post(port, state), disconnectPlayer);
      if (!document.fullscreenElement)
        video.scrollIntoView({ block: "nearest", inline: "nearest" });
      watcher.reportVideo();
    }
  }

  function findVideo(): HTMLVideoElement | undefined {
    const videos = [...document.querySelectorAll("video")].filter(
      (video) => video.videoWidth > 0 && video.getBoundingClientRect().width > 0,
    );
    return videos.find((video) => !video.paused) ?? videos[0];
  }

  function startMulti(id: string) {
    const video = findVideo();
    if (!video) return { error: "Start a YouTube video first." };
    if (document.pictureInPictureElement) return { error: "Close native PiP for this tab first." };
    connectPlayer(video, id);
    return { started: true };
  }

  function showPageButton() {
    fallbackButton?.remove();
    const button = document.createElement("button");
    fallbackButton = button;
    button.type = "button";
    button.textContent = "Open UnscriptedPIP";
    Object.assign(button.style, {
      position: "fixed",
      right: "20px",
      bottom: "20px",
      zIndex: "2147483647",
      padding: "10px 14px",
      border: "1px solid #777",
      borderRadius: "6px",
      background: "#202020",
      color: "#fff",
      font: "14px system-ui",
      cursor: "pointer",
    });
    button.addEventListener("click", async () => {
      const result = await toggle(false);
      if (result.error) button.textContent = result.error;
      else button.remove();
    });
    document.documentElement.append(button);
    button.focus();
  }

  async function toggle(allowFallback = true): Promise<PlayerStatus> {
    try {
      if (active?.multi) return { ...inspect(), error: "Close Multi PiP for this tab first." };
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return inspect();
      }
      const video = findVideo();
      if (!video) return { open: false, error: "Start a YouTube video first." };
      await video.requestPictureInPicture();
      if (document.pictureInPictureElement === video) connectPlayer(video);
      return inspect();
    } catch (error) {
      if (allowFallback && error instanceof Error && error.name === "NotAllowedError") {
        showPageButton();
        return { open: false, usePageButton: true };
      }
      return { ...inspect(), error: "Chrome could not open PiP for this video." };
    }
  }

  return { inspect: restoreConnection, toggle, startMulti, version };
}

const version = chrome.runtime.getManifest().version;
if (globalThis.unscriptedPipPlayer?.version !== version) {
  globalThis.unscriptedPipPlayer = createSourcePlayer(version);
}
