/**
 * Web Audio AnalyserNode spectrum calculation.
 * Follows the W3C Web Audio spec for getFloatFrequencyData with smoothing 0:
 * periodic Blackman window (alpha 0.16), FFT, magnitude divided by fftSize,
 * then 20 * log10 to decibels.
 */

import { fft } from "../../src/lib/fft";

export { fft };

const BLACKMAN_ALPHA = 0.16;

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * Periodic Blackman window of length size with alpha 0.16, matching
 * Web Audio's AnalyserNode specification.
 */
export function blackmanWindow(size: number): Float64Array {
  const a0 = (1 - BLACKMAN_ALPHA) / 2;
  const a1 = 0.5;
  const a2 = BLACKMAN_ALPHA / 2;
  const win = new Float64Array(size);
  const step = (2 * Math.PI) / size;
  for (let i = 0; i < size; i++) {
    win[i] = a0 - a1 * Math.cos(step * i) + a2 * Math.cos(2 * step * i);
  }
  return win;
}

export type AnalyserFft = {
  fftSize: number;
  frequencyBinCount: number;
  computeFrequencyDb: (timeDomain: Float32Array, out?: Float32Array) => Float32Array;
};

/**
 * Reusable spectrum computer for one fftSize. Preallocates the window and
 * work buffers so replaying many frames stays fast with no per frame garbage.
 */
export function createAnalyserFft(fftSize: number): AnalyserFft {
  if (!isPowerOfTwo(fftSize)) {
    throw new Error(`fftSize must be a power of two (got ${fftSize})`);
  }
  const win = blackmanWindow(fftSize);
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const bins = fftSize >> 1;
  const invN = 1 / fftSize;

  const computeFrequencyDb = (timeDomain: Float32Array, out?: Float32Array): Float32Array => {
    const target = out ?? new Float32Array(bins);
    let anyNonZero = false;
    for (let i = 0; i < fftSize; i++) {
      const sample = i < timeDomain.length ? timeDomain[i] : 0;
      if (sample !== 0) anyNonZero = true;
      re[i] = sample * win[i];
      im[i] = 0;
    }

    if (!anyNonZero) {
      target.fill(-Infinity);
      return target;
    }

    fft(re, im);

    for (let k = 0; k < bins; k++) {
      const mag = Math.hypot(re[k], im[k]) * invN;
      target[k] = mag > 0 ? 20 * Math.log10(mag) : -Infinity;
    }
    return target;
  };

  return { fftSize, frequencyBinCount: bins, computeFrequencyDb };
}
