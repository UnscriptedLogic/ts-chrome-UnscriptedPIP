interface ChromeTabVideoConstraints extends MediaTrackConstraints {
  mandatory: {
    chromeMediaSource: "tab";
    chromeMediaSourceId: string;
    maxFrameRate: number;
  };
}

export function createTabCapture(video: HTMLVideoElement, onEnded: () => void) {
  let stream: MediaStream | undefined;
  let closed = false;

  function stop() {
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
    video.srcObject = null;
  }

  return {
    async start(id: string) {
      try {
        const constraints: ChromeTabVideoConstraints = {
          mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: id, maxFrameRate: 30 },
        };
        const capture = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: constraints,
        });
        if (closed) {
          for (const track of capture.getTracks()) track.stop();
          return "closed";
        }
        stream = capture;
        video.srcObject = stream;
        for (const track of stream.getTracks()) {
          track.addEventListener("ended", () => {
            if (!closed) onEnded();
          });
        }
        await video.play();
        return closed ? "closed" : "capturing";
      } catch {
        stop();
        return closed ? "closed" : "error";
      }
    },
    dispose() {
      closed = true;
      stop();
    },
  };
}
