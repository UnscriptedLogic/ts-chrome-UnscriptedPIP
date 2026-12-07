import { isAudioException } from "../shared/audio-exceptions";
import { post } from "../shared/chrome";
import type { SourceEvent } from "../shared/messages";
import { maxFadeDuration, type Settings } from "../shared/settings";
import type { SessionPorts } from "./session";

type AudioSettings = Pick<
  Settings,
  "autoPause" | "audioExceptions" | "fadeOut" | "fadeIn" | "resumeDelay"
>;

export function createAudioMonitor(getSessions: () => SessionPorts[], initial: AudioSettings) {
  let settings = initial;
  let tabRevision = 0;
  let audioTimer: ReturnType<typeof setTimeout> | undefined;
  let targetAudio = false;
  let audioChangedAt = 0;
  let sentAudio = false;

  function sendAudio(port: chrome.runtime.Port | undefined) {
    const { fadeOut, fadeIn } = settings;
    post(port, {
      type: "competingAudio",
      active: sentAudio && settings.autoPause,
      fadeOut,
      fadeIn,
    });
  }

  function scheduleAudio() {
    clearTimeout(audioTimer);
    if (targetAudio === sentAudio) return;
    const delay = !settings.autoPause ? 0 : targetAudio ? 1000 : settings.resumeDelay;
    audioTimer = setTimeout(
      () => {
        sentAudio = targetAudio;
        for (const session of getSessions()) sendAudio(session.videoPort);
      },
      Math.max(0, delay - (performance.now() - audioChangedAt)),
    );
  }

  function reportAudio(active: boolean) {
    const next = settings.autoPause && active;
    if (next === targetAudio) return;
    targetAudio = next;
    audioChangedAt = performance.now();
    scheduleAudio();
  }

  async function sampleTabs() {
    const revision = ++tabRevision;
    const sessions = getSessions();
    if (sessions.length === 0) {
      clearTimeout(audioTimer);
      targetAudio = sentAudio = false;
      return;
    }
    if (!settings.autoPause) {
      reportAudio(false);
      return;
    }
    try {
      const audible = await chrome.tabs.query({ audible: true });
      if (revision !== tabRevision) return;
      const managed = new Set(sessions.flatMap(({ tabId, playerTabId }) => [tabId, playerTabId]));
      reportAudio(
        audible.some(
          (tab) =>
            !managed.has(tab.id) &&
            !tab.mutedInfo?.muted &&
            !isAudioException(tab.url, settings.audioExceptions),
        ),
      );
    } catch {
      if (revision === tabRevision) reportAudio(false);
    }
  }

  return {
    sampleTabs,
    updateSettings(next: AudioSettings) {
      const timingChanged =
        next.autoPause !== settings.autoPause || next.resumeDelay !== settings.resumeDelay;
      settings = next;
      if (!settings.autoPause) reportAudio(false);
      if (timingChanged) scheduleAudio();
    },
    connectSource(port: chrome.runtime.Port) {
      connectFadeClock(port);
      if (sentAudio) sendAudio(port);
    },
  };
}

function connectFadeClock(port: chrome.runtime.Port) {
  // Keep fade ticks off the source tab's throttled timers.
  let clock: { id: number; timer: ReturnType<typeof setInterval> } | undefined;
  function stopClock() {
    if (!clock) return;
    clearInterval(clock.timer);
    clock = undefined;
  }
  port.onDisconnect.addListener(stopClock);
  port.onMessage.addListener((message: SourceEvent) => {
    if (message.type === "cancelFade" && clock?.id === message.id) stopClock();
    if (message.type !== "startFade") return;
    const { id, duration } = message;
    if (
      !Number.isSafeInteger(id) ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > maxFadeDuration
    )
      return;
    stopClock();
    const started = performance.now();
    const timer = setInterval(
      () => {
        const progress = Math.min(1, (performance.now() - started) / duration);
        post(port, { type: "fadeProgress", id, progress });
        if (progress === 1) stopClock();
      },
      Math.min(40, duration),
    );
    clock = { id, timer };
  });
}
