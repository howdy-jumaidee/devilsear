// Reference tone: tap a string key to hear its target note, so tuning by
// ear is possible. One lazily created AudioContext is shared by all calls
// and resumed on each tap, since the tap is the user gesture.
// Kept separate from audio-engine.ts: the engine owns the mic stream and
// its own context, this owns playback only.

import { noteToFreq } from "./audio-engine";
import { A4_DEFAULT } from "./concert-pitch";

let ctx: AudioContext | null = null;
let audibleUntil = 0;
let current: { oscillators: OscillatorNode[]; gain: GainNode } | null = null;

function getCtx(): AudioContext {
  if (!ctx) {
    const AC: typeof AudioContext =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
  }
  return ctx;
}

/**
 * The real frequency of a string's target note. noteToFreq counts in A440,
 * so the result is scaled by a4 / 440 to sound at the chosen concert pitch.
 * At the default 440 nothing changes.
 */
export function referenceFrequency(midi: number, a4: number = A4_DEFAULT): number {
  return noteToFreq(midi) * (a4 / A4_DEFAULT);
}

// How long a tap can reach the mic. The tone rings for 1.8 s, but after 1.2 s
// it is about 44 dB down, far under the engine's volume gate. A longer wait
// would only keep the player from their own string.
export const AUDIBLE_MS = 1_200;

/** True while the tone is loud enough for the mic to hear it. */
export function isReferenceToneAudible(now: number): boolean {
  return now < audibleUntil;
}

export function playReferenceTone(midi: number, a4: number = A4_DEFAULT): void {
  const ac = getCtx();
  // The tap is the user gesture, so resume on every call. iOS Safari hands
  // back a suspended context until resume() runs inside a gesture.
  void ac.resume();
  audibleUntil = performance.now() + AUDIBLE_MS;

  // A new tap stops the tone that is still ringing: ramp it to 0 over
  // 20 ms so it does not click, then stop its oscillators.
  if (current) {
    const { oscillators, gain } = current;
    current = null;
    const t = ac.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.02);
    for (const osc of oscillators) {
      try {
        osc.stop(t + 0.02);
      } catch {
        // Already stopped — safe to ignore.
      }
    }
  }

  const freq = referenceFrequency(midi, a4);
  const gain = ac.createGain();
  gain.connect(ac.destination);

  // Soft plucked tone: a sine at the frequency, plus a triangle one
  // octave up at a quarter of the level for a bit of string brightness.
  const sine = ac.createOscillator();
  sine.type = "sine";
  sine.frequency.value = freq;
  sine.connect(gain);

  const triangle = ac.createOscillator();
  triangle.type = "triangle";
  triangle.frequency.value = freq * 2;
  const triangleLevel = ac.createGain();
  triangleLevel.gain.value = 0.25;
  triangle.connect(triangleLevel);
  triangleLevel.connect(gain);

  // Envelope: 0 to 0.22 in 12 ms, then exponential decay to 0.0001 over
  // 1.8 s, then stop both oscillators.
  const t = ac.currentTime;
  const peak = t + 0.012;
  const end = peak + 1.8;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.22, peak);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  sine.start(t);
  triangle.start(t);
  sine.stop(end);
  triangle.stop(end);

  current = { oscillators: [sine, triangle], gain };
}
