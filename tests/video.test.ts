import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { CompetingAudio, FadeCommand, SourceCommand } from "../src/shared/messages.ts";

const videoScript = readFileSync(new URL("../extension-js/video.js", import.meta.url), "utf8");

async function openPlayer() {
  let receive: ((message: SourceCommand) => void) | undefined;
  const messages: FadeCommand[] = [];
  const document = {
    pictureInPictureElement: null as EventTarget | null,
    querySelectorAll: () => [video],
    async exitPictureInPicture() {
      this.pictureInPictureElement = null;
      video.dispatchEvent(new Event("leavepictureinpicture"));
    },
  };
  const video = Object.assign(new EventTarget(), {
    videoWidth: 640,
    volume: 0.8,
    paused: false,
    getBoundingClientRect: () => ({ width: 640 }),
    async requestPictureInPicture() {
      document.pictureInPictureElement = video;
    },
    pause() {
      video.paused = true;
      video.dispatchEvent(new Event("pause"));
    },
    async play() {
      video.paused = false;
      video.dispatchEvent(new Event("play"));
    },
  });
  const port = {
    onMessage: {
      addListener(listener: (message: SourceCommand) => void) {
        receive = listener;
      },
    },
    onDisconnect: { addListener() {} },
    postMessage(message: FadeCommand) {
      messages.push(message);
    },
    disconnect() {},
  };
  const context = {
    unscriptedPipPlayer: undefined as typeof globalThis.unscriptedPipPlayer,
    document,
    window: new EventTarget(),
    chrome: { runtime: { connect: () => port, getManifest: () => ({ version: "test" }) } },
  };
  runInNewContext(videoScript, context);
  const player = context.unscriptedPipPlayer;
  assert.ok(player);
  await player.toggle();
  const send = receive;
  assert.ok(send);
  return {
    video,
    competingAudio: (
      active: boolean,
      timing?: Partial<Pick<CompetingAudio, "fadeIn" | "fadeOut">>,
    ) => send({ type: "competingAudio", active, fadeIn: 0, fadeOut: 0, ...timing }),
    stepFade(progress: number) {
      const clock = messages.findLast((message) => message.type === "startFade");
      assert.ok(clock);
      send({ type: "fadeProgress", id: clock.id, progress });
    },
    messages,
    close: () => player.toggle(),
  };
}

test("resumes only a pause initiated by the extension", async () => {
  const { video, competingAudio } = await openPlayer();
  competingAudio(true);
  assert.equal(video.paused, true);
  competingAudio(false);
  assert.equal(video.paused, false);

  video.pause();
  competingAudio(true);
  competingAudio(false);
  assert.equal(video.paused, true);
});

test("fades out before pausing and fades in to the user's volume after resuming", async () => {
  const { video, competingAudio, stepFade, messages } = await openPlayer();
  competingAudio(true, { fadeOut: 400 });
  assert.equal(messages.findLast((message) => message.type === "startFade")?.duration, 400);
  stepFade(0.5);
  assert.equal(video.volume, 0.4);
  assert.equal(video.paused, false);
  stepFade(1);
  assert.equal(video.paused, true);
  assert.equal(video.volume, 0.8);

  competingAudio(false, { fadeIn: 600 });
  assert.equal(video.volume, 0);
  await Promise.resolve();
  assert.equal(messages.findLast((message) => message.type === "startFade")?.duration, 600);
  stepFade(0.5);
  assert.equal(video.volume, 0.4);
  stepFade(1);
  assert.equal(video.volume, 0.8);
  assert.equal(video.paused, false);
});

test("cancels a fade on manual pause or close without leaving the volume lowered", async () => {
  const { video, competingAudio, stepFade, close } = await openPlayer();
  competingAudio(true, { fadeOut: 300 });
  stepFade(0.5);
  video.pause();
  competingAudio(false);
  assert.equal(video.paused, true);
  assert.equal(video.volume, 0.8);

  await video.play();
  competingAudio(true, { fadeOut: 300 });
  stepFade(0.5);
  await close();
  assert.equal(video.volume, 0.8);
});

test("restores audio without pausing if other-tab audio clears mid-fade", async () => {
  const { video, competingAudio, stepFade } = await openPlayer();
  competingAudio(true, { fadeOut: 500 });
  stepFade(0.5);
  competingAudio(false, { fadeIn: 200 });
  stepFade(1);
  assert.equal(video.volume, 0.8);
  assert.equal(video.paused, false);
});

test("preserves a manual volume change during a fade", async () => {
  const { video, competingAudio, stepFade } = await openPlayer();
  competingAudio(true, { fadeOut: 300 });
  stepFade(0.25);
  video.volume = 0.3;
  stepFade(0.5);
  assert.equal(video.paused, true);
  assert.equal(video.volume, 0.3);

  competingAudio(false);
  assert.equal(video.paused, false);
  assert.equal(video.volume, 0.3);
});

test("manual playback overrides the interruption and closing PiP preserves a pause", async () => {
  const { video, competingAudio, close } = await openPlayer();
  competingAudio(true);
  await video.play();
  competingAudio(true);
  assert.equal(video.paused, false);
  competingAudio(false);

  competingAudio(true);
  await close();
  assert.equal(video.paused, true);
});
