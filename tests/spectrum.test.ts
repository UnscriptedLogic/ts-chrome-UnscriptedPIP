import assert from "node:assert/strict";
import { test } from "node:test";
import { createSpectrumMeter } from "../src/content/spectrum.ts";

const fftSize = 4096;
const rate = 48000;
const index = (hz: number) => Math.round((hz * fftSize) / rate);

test("renders treble on the left and bass on the right", () => {
  const bass = new Float32Array(fftSize / 2).fill(-Infinity);
  const treble = new Float32Array(fftSize / 2).fill(-Infinity);
  bass[index(55)] = treble[index(9000)] = -40;
  const meter = createSpectrumMeter(fftSize, rate);
  const low = meter.read(bass, 1);
  const high = meter.read(treble, 1);
  assert.ok(low.indexOf(255) > low.length * 0.75);
  assert.ok(high.indexOf(255) >= 0 && high.indexOf(255) < high.length * 0.25);
  assert.equal(Math.max(...meter.read(bass, 0.25)), 64);
  assert.equal(Math.max(...meter.read(bass, 3)), 255);
});

test("separates close peaks and falls when the next beat is quieter", () => {
  const meter = createSpectrumMeter(fftSize, rate);
  const input = new Float32Array(fftSize / 2).fill(-44);
  input[index(800)] = -38;
  input[index(55)] = -32;
  const beat = meter.read(input, 1);
  assert.equal(Math.max(...beat), 255);
  assert.ok(Math.min(...beat) < 80);
  const quieter = meter.read(
    input.map((value) => value - 12),
    1,
  );
  assert.ok(Math.max(...quieter) < 200);
  assert.deepEqual(meter.read(input.fill(-Infinity), 1), []);
  input[index(55)] = -75;
  assert.equal(Math.max(...meter.read(input, 1)), 255);
});
