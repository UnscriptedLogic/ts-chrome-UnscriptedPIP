import type { CompetingAudio, FadeCommand, FadeProgress } from "../shared/messages";

interface Fade {
  video: HTMLVideoElement;
  direction: "in" | "out";
  originalVolume: number;
  startVolume: number;
  lastVolume: number;
  id?: number;
}

export function createAutoPause(
  source: HTMLVideoElement,
  sendFadeMessage: (message: FadeCommand) => void,
) {
  let competingAudio = false;
  let pausedByExtension = false;
  let fade: Fade | undefined;
  let fadeId = 0;

  function cancelFade(restore = true) {
    const current = fade;
    if (!current) return;
    fade = undefined;
    if (current.id) sendFadeMessage({ type: "cancelFade", id: current.id });
    if (current.video.volume !== current.lastVolume) return current.video.volume;
    if (restore) current.video.volume = current.originalVolume;
    return current.originalVolume;
  }

  function createFade(direction: Fade["direction"], originalVolume: number): Fade {
    fade = {
      video: source,
      direction,
      originalVolume,
      startVolume: source.volume,
      lastVolume: source.volume,
    };
    return fade;
  }

  function startFade(current: Fade, duration: number) {
    const end = current.direction === "out" ? 0 : current.originalVolume;
    if (!duration || current.video.muted || current.startVolume === end) {
      finishFade(current);
      return;
    }
    current.id = ++fadeId;
    sendFadeMessage({ type: "startFade", id: current.id, duration });
  }

  function finishFade(current: Fade) {
    const volume = cancelFade(false);
    const { video } = current;
    if (current.direction === "out" && !video.paused && !video.ended) {
      pausedByExtension = true;
      video.pause();
    }
    if (volume !== undefined && video.volume === current.lastVolume) video.volume = volume;
  }

  function advanceFade({ id, progress }: FadeProgress) {
    const current = fade;
    if (!current || current.id !== id) return;
    if (current.video.paused || current.video.ended) {
      cancelFade();
      return;
    }
    if (current.video.volume !== current.lastVolume || current.video.muted) {
      finishFade(current);
      return;
    }
    const end = current.direction === "out" ? 0 : current.originalVolume;
    current.lastVolume = current.startVolume + (end - current.startVolume) * progress;
    current.video.volume = current.lastVolume;
    if (progress >= 1) finishFade(current);
  }

  function resumeWithFade(duration: number) {
    const video = source;
    if (!duration || video.muted || video.volume === 0) {
      video.play().catch(() => {});
      return;
    }
    const originalVolume = video.volume;
    video.volume = 0;
    const current = createFade("in", originalVolume);
    video
      .play()
      .then(() => {
        if (fade === current) startFade(current, duration);
      })
      .catch(() => {
        if (fade === current) cancelFade();
      });
  }

  function updateCompetingAudio({ active, fadeOut, fadeIn }: CompetingAudio) {
    if (competingAudio === active) return;
    competingAudio = active;
    const previous = fade;
    const originalVolume = cancelFade(false) ?? source.volume;
    if (active) {
      if (!source.paused && !source.ended) {
        startFade(createFade("out", originalVolume), fadeOut);
      } else if (previous) {
        source.volume = originalVolume;
      }
      return;
    }

    const shouldResume = pausedByExtension && source.paused && !source.ended;
    pausedByExtension = false;
    if (shouldResume) {
      if (previous) source.volume = originalVolume;
      resumeWithFade(fadeIn);
    } else if (previous && !source.paused && !source.ended) {
      startFade(createFade("in", originalVolume), fadeIn);
    } else if (previous) {
      source.volume = originalVolume;
    }
  }

  function onPlay() {
    if (competingAudio) pausedByExtension = false;
  }

  function resetAudioState() {
    cancelFade();
    competingAudio = false;
    pausedByExtension = false;
  }

  function onPlaybackStopped() {
    if (source.paused || source.ended) cancelFade();
  }

  source.addEventListener("play", onPlay);
  source.addEventListener("pause", onPlaybackStopped);
  source.addEventListener("ended", onPlaybackStopped);

  return {
    updateCompetingAudio,
    advanceFade,
    dispose() {
      resetAudioState();
      source.removeEventListener("play", onPlay);
      source.removeEventListener("pause", onPlaybackStopped);
      source.removeEventListener("ended", onPlaybackStopped);
    },
  };
}
