import type { VisualizerFrame } from "../shared/messages";
import type { VisualizerStyle } from "../shared/settings";
import { createSpectrumMeter } from "./spectrum";

type CapturableVideo = HTMLVideoElement & { captureStream?: () => MediaStream };

export function createVisualizer(video: CapturableVideo, send: (frame: VisualizerFrame) => void) {
  let style: VisualizerStyle | "Off" = "Off";
  let gain = 1;
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let analyser: AnalyserNode | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let audioTrack: MediaStreamTrack | undefined;
  let hadSignal = false;
  let meter: ReturnType<typeof createSpectrumMeter> | undefined;
  const spectrum = new Float32Array(2048);

  function clearFrame() {
    if (hadSignal && style !== "Off") send({ type: "visualizerFrame", style, samples: [] });
    hadSignal = false;
  }

  function stopVideoTracks() {
    for (const track of stream?.getVideoTracks() ?? []) track.stop();
  }

  function resume() {
    if (context?.state === "suspended") void context.resume().catch(() => {});
  }

  function start() {
    if (style === "Off" || stream || video.readyState < 2 || !video.captureStream) return;
    try {
      stream = video.captureStream();
      stream.addEventListener("addtrack", stopVideoTracks);
      stopVideoTracks();
      context = new AudioContext();
      analyser = context.createAnalyser();
      analyser.fftSize = spectrum.length * 2;
      analyser.smoothingTimeConstant = 0.28;
      meter = createSpectrumMeter(analyser.fftSize, context.sampleRate);
      resume();
    } catch {
      release();
    }
  }

  function release() {
    source?.disconnect();
    source = analyser = undefined;
    meter = undefined;
    audioTrack = undefined;
    if (context) void context.close().catch(() => {});
    context = undefined;
    stream?.removeEventListener("addtrack", stopVideoTracks);
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
  }

  function sample() {
    if (style === "Off" || !context || !analyser || !stream || !meter) return;
    const track = stream.getAudioTracks().find((item) => item.readyState === "live");
    if (track !== audioTrack) {
      source?.disconnect();
      source = undefined;
      audioTrack = track;
      meter.reset();
      if (track) {
        source = context.createMediaStreamSource(new MediaStream([track]));
        source.connect(analyser);
      }
    }
    if (
      !track ||
      track.muted ||
      video.paused ||
      video.muted ||
      video.volume === 0 ||
      context.state !== "running"
    ) {
      clearFrame();
      meter.reset();
      return;
    }
    analyser.getFloatFrequencyData(spectrum);
    const samples = meter.read(spectrum, Math.min(1, video.volume * 4) * gain);
    if (!samples.some((value) => value > 1)) {
      clearFrame();
      return;
    }
    hadSignal = true;
    send({ type: "visualizerFrame", style, samples });
  }

  function startSampling() {
    start();
    resume();
  }

  function onPlay() {
    if (style !== "Off") startSampling();
  }

  function setStyle(next: typeof style, sensitivity = 100) {
    gain = sensitivity / 100;
    if (style === next) return;
    clearFrame();
    style = next;
    if (style === "Off") {
      release();
      return;
    }
    startSampling();
  }

  video.addEventListener("playing", onPlay);
  video.addEventListener("loadeddata", onPlay);
  window.addEventListener("pointerdown", resume);
  window.addEventListener("keydown", resume);
  return {
    setStyle,
    sample,
    dispose() {
      setStyle("Off");
      video.removeEventListener("playing", onPlay);
      video.removeEventListener("loadeddata", onPlay);
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
    },
  };
}
