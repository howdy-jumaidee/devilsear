import { describe, expect, test } from "bun:test";
import { AudioEngine } from "../../src/lib/audio-engine";
import { blackmanWindow, createAnalyserFft, fft } from "./fft";
import { createSampleSource, getEngineFftSize } from "./replay";

function slowDft(input: Float64Array): { re: Float64Array; im: Float64Array } {
  const n = input.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let sumRe = 0;
    let sumIm = 0;
    for (let t = 0; t < n; t++) {
      const angle = (-2 * Math.PI * k * t) / n;
      sumRe += input[t] * Math.cos(angle);
      sumIm += input[t] * Math.sin(angle);
    }
    re[k] = sumRe;
    im[k] = sumIm;
  }
  return { re, im };
}

describe("FFT and Web Audio AnalyserNode spectrum", () => {
  test("radix 2 FFT matches slow DFT on a multi tone signal", () => {
    const n = 256;
    const signal = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      signal[i] =
        0.7 * Math.sin((2 * Math.PI * 5 * i) / n + 0.3) +
        0.35 * Math.cos((2 * Math.PI * 19 * i) / n - 0.8) -
        0.2 * Math.sin((2 * Math.PI * 63 * i) / n);
    }

    const expected = slowDft(signal);
    const re = new Float64Array(signal);
    const im = new Float64Array(n);
    fft(re, im);

    for (let k = 0; k < n; k++) {
      expect(Math.abs(re[k] - expected.re[k])).toBeLessThan(1e-9);
      expect(Math.abs(im[k] - expected.im[k])).toBeLessThan(1e-9);
    }
  });

  test("computeFrequencyDb matches the exact dB level of a windowed sine", () => {
    // A bin centered sine of amplitude A multiplied by a periodic Blackman
    // window (alpha 0.16, mean a0 = 0.42) has peak magnitude (0.42 * A / 2)
    // after dividing by fftSize.
    const fftSize = 1024;
    const bin = 37;
    const amp = 0.5;
    const time = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      time[i] = amp * Math.sin((2 * Math.PI * bin * i) / fftSize);
    }

    const analyser = createAnalyserFft(fftSize);
    const db = analyser.computeFrequencyDb(time);
    const expectedPeakDb = 20 * Math.log10((0.42 * amp) / 2);

    expect(db.length).toBe(fftSize / 2);
    expect(Math.abs(db[bin] - expectedPeakDb)).toBeLessThan(0.01);
    // Side lobes far from the tone should be far below the main peak.
    expect(db[bin + 20]).toBeLessThan(expectedPeakDb - 60);
  });

  test("Blackman window has alpha 0.16 mean of 0.42 and starts at zero", () => {
    const win = blackmanWindow(1024);
    expect(Math.abs(win[0])).toBeLessThan(1e-12);
    expect(Math.abs(win[512] - 1)).toBeLessThan(1e-12);
    const mean = win.reduce((s, v) => s + v, 0) / win.length;
    expect(Math.abs(mean - 0.42)).toBeLessThan(1e-12);
  });

  test("silence produces -Infinity dB in every bin", () => {
    const analyser = createAnalyserFft(256);
    const db = analyser.computeFrequencyDb(new Float32Array(256));
    expect(Array.from(db).every((v) => v === -Infinity)).toBe(true);
  });

  test("sample AudioSource reads fftSize from AudioEngine and pads zeros before start", () => {
    expect(getEngineFftSize()).toBe(new AudioEngine().fftSize);

    const sampleRate = 48000;
    const samples = new Float32Array(sampleRate);
    for (let i = 0; i < samples.length; i++) samples[i] = i + 1;

    const { source, setTimeMs } = createSampleSource(samples, sampleRate, 1024);
    expect(source.fftSize).toBe(1024);

    // At t = 0, the whole window is zeros.
    setTimeMs(0);
    expect(source.getTimeDomain()!.every((v) => v === 0)).toBe(true);

    // At 10 ms (480 samples), the first 1024 - 480 = 544 samples are zero and
    // the last 480 samples are samples[0..479].
    setTimeMs(10);
    const buf = source.getTimeDomain()!;
    expect(buf[543]).toBe(0);
    expect(buf[544]).toBe(1);
    expect(buf[1023]).toBe(480);
  });
});
