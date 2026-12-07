import { visualizerSampleCount } from "../shared/messages.ts";

export function createSpectrumMeter(fftSize: number, rate: number) {
  const lowest = 30;
  const highest = Math.min(16000, rate / 2);
  const bin = (band: number) =>
    Math.min(
      fftSize / 2 - 1,
      Math.round((lowest * (highest / lowest) ** (band / visualizerSampleCount) * fftSize) / rate),
    );
  const bands = Array.from({ length: visualizerSampleCount }, (_, index) => {
    const band = visualizerSampleCount - index - 1;
    return { start: bin(band), end: Math.max(bin(band) + 1, bin(band + 1)) };
  });
  let reference = -Infinity;

  return {
    reset() {
      reference = -Infinity;
    },
    read(input: Float32Array, gain: number): number[] {
      const levels = bands.map(({ start, end }) => {
        let peak = -Infinity;
        for (let index = start; index < end; index++) peak = Math.max(peak, input[index]);
        return peak;
      });
      const peak = Math.max(...levels);
      if (peak < -95) {
        reference = -Infinity;
        return [];
      }

      // Let attacks through immediately while keeping recent peaks as a reference for quieter beats.
      reference = Math.max(peak, reference - 0.55);
      const sorted = [...levels].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const floor = Math.min(reference - 16, Math.max(reference - 42, median - 5, -100));
      return levels.map((level) => {
        const height = Math.max(0, (level - floor) / (reference - floor));
        return Math.round(255 * Math.min(1, height ** 1.6 * gain));
      });
    },
  };
}
