import type { SourceState, VideoCrop } from "../shared/messages";

function readCrop(video: HTMLVideoElement): VideoCrop | null {
  const rect = video.getBoundingClientRect();
  if (
    rect.width <= 1 ||
    rect.height <= 1 ||
    rect.left < -1 ||
    rect.top < -1 ||
    rect.right > innerWidth + 1 ||
    rect.bottom > innerHeight + 1
  )
    return null;
  const x = Math.max(0, rect.left) / innerWidth;
  const y = Math.max(0, rect.top) / innerHeight;
  return {
    x,
    y,
    width: Math.min(innerWidth, rect.right) / innerWidth - x,
    height: Math.min(innerHeight, rect.bottom) / innerHeight - y,
  };
}

export function watchSource(
  video: HTMLVideoElement,
  send: (state: SourceState) => void,
  onRemoved: () => void,
) {
  let lastUpdate: string | undefined;
  function reportVideo() {
    if (!video.isConnected) {
      onRemoved();
      return;
    }
    const update: SourceState = {
      type: "sourceState",
      crop: readCrop(video),
      paused: video.paused,
      muted: video.muted,
    };
    const serialized = JSON.stringify(update);
    if (serialized === lastUpdate) return;
    lastUpdate = serialized;
    send(update);
  }

  const events = ["play", "pause", "volumechange", "resize", "ended"];
  for (const event of events) video.addEventListener(event, reportVideo);
  const observer = new ResizeObserver(reportVideo);
  observer.observe(video);
  window.addEventListener("scroll", reportVideo, true);
  window.addEventListener("resize", reportVideo);
  const interval = window.setInterval(reportVideo, 500);
  return {
    reportVideo,
    dispose() {
      observer.disconnect();
      window.clearInterval(interval);
      for (const event of events) video.removeEventListener(event, reportVideo);
      window.removeEventListener("scroll", reportVideo, true);
      window.removeEventListener("resize", reportVideo);
    },
  };
}
