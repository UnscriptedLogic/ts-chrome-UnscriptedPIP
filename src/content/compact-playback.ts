import type { CompactAction, CompactPlayback } from "../shared/messages";

export function createCompactPlayback(
  video: HTMLVideoElement,
  send: (state: CompactPlayback) => void,
) {
  const events = ["play", "pause", "ended", "loadedmetadata", "emptied"];
  let timer: ReturnType<typeof setInterval> | undefined;
  let lastState = "";

  function trackButton(direction: "previous" | "next") {
    const player = video.closest("#movie_player, .html5-video-player");
    const selector = direction === "previous" ? ".ytp-prev-button" : ".ytp-next-button";
    const button = player?.querySelector<HTMLElement>(selector);
    if (
      !button ||
      button.hidden ||
      button.hasAttribute("disabled") ||
      button.getAttribute("aria-disabled") === "true" ||
      getComputedStyle(button).display === "none"
    )
      return undefined;
    return button;
  }

  function report() {
    const state: CompactPlayback = {
      type: "compactPlayback",
      paused: video.paused || video.ended,
      looping: video.loop,
      previous: Boolean(trackButton("previous")),
      next: Boolean(trackButton("next")),
    };
    const serialized = JSON.stringify(state);
    if (serialized === lastState) return;
    lastState = serialized;
    send(state);
  }

  function watch(visible: boolean) {
    if (visible === (timer !== undefined)) return;
    if (visible) {
      lastState = "";
      for (const event of events) video.addEventListener(event, report);
      timer = setInterval(report, 500);
      report();
    } else {
      clearInterval(timer);
      timer = undefined;
      for (const event of events) video.removeEventListener(event, report);
    }
  }

  return {
    watch,
    act(action: CompactAction) {
      if (timer === undefined) return;
      switch (action) {
        case "play":
          void video.play().catch(report);
          break;
        case "pause":
          video.pause();
          break;
        case "previous":
        case "next":
          trackButton(action)?.click();
          break;
        case "loop":
          video.loop = !video.loop;
          break;
      }
      report();
    },
    dispose: () => watch(false),
  };
}
