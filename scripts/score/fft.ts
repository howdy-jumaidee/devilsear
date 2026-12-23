/**
 * Small radix 2 FFT and Web Audio AnalyserNode spectrum calculation.
 * Follows the W3C Web Audio spec for getFloatFrequencyData with smoothing 0:
 * periodic Blackman window (alpha 0.16), FFT, magnitude divided by fftSize,
 * then 20 * log10 to decibels.
 */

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

/**
 * In place iterative radix 2 Cooley Tukey forward FFT.
 * Length of re and im must match and be a power of two.
 */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (im.length !== n || !isPowerOfTwo(n)) {
    throw new Error(`FFT size must be a power of two (got ${n} and ${im.length})`);
  }

  // Bit reversal permutation.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  // Butterfly stages.
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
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
