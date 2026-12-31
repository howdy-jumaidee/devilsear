import type { AudioSource } from "../../src/hooks/use-listener";
import { createAnalyserFft } from "./fft";

// Simulated strings with overtones, through the same spectrum the browser makes.
// For tests only. Real sound is harder, so nothing here is a score.
const FFT_SIZE = 8192;
const OVERTONES = [1, 0.5, 0.3, 0.18, 0.12, 0.08];
const analyser = createAnalyserFft(FFT_SIZE);

/** A string as a midi number, or a midi number and how loud it is. */
export type SimulatedString = number | [midi: number, level: number];

/** Strings ringing together, steadily. a4 is the concert pitch they are tuned to. */
export function ringing(strings: SimulatedString[], sampleRate = 48000, a4 = 440): AudioSource {
  const samples = new Float32Array(FFT_SIZE);
  strings.forEach((string, n) => {
    const [midi, loud] = typeof string === "number" ? [string, 1] : string;
    const f = a4 * 2 ** ((midi - 69) / 12);
    OVERTONES.forEach((level, h) => {
      // A phase of its own for each partial, as on a real strum.
      const phase = n * 1.7 + h * 2.3;
      for (let i = 0; i < FFT_SIZE; i++) {
        samples[i] +=
          0.1 * loud * level * Math.sin((2 * Math.PI * f * (h + 1) * i) / sampleRate + phase);
      }
    });
  });
  const spectrum = analyser.computeFrequencyDb(samples).slice();
  return {
    sampleRate,
    fftSize: FFT_SIZE,
    getTimeDomain: () => samples,
    getFrequencyData: () => spectrum,
  };
}
