// Sounds, made with the browser's own tone generator so there is no file to
// load. A browser only allows sound after a tap, and none at all while the
// phone is locked or another app is in front.

const PATTERNS = {
  // [start in seconds, length, pitch]
  par: [
    [0, 0.25, 880],
    [0.35, 0.25, 880],
    [0.7, 0.5, 1175],
  ],
  crew: [
    [0, 0.2, 1400],
    [0.22, 0.2, 950],
    [0.44, 0.2, 1400],
    [0.66, 0.2, 950],
    [0.88, 0.2, 1400],
    [1.1, 0.3, 950],
  ],
  mark: [[0, 0.18, 660]],
};
const BUZZ = { par: [300, 150, 300, 150, 600], crew: [200, 100, 200, 100, 200, 100, 600], mark: [120] };

let context = null;
const listeners = new Set();
const changed = () => listeners.forEach((l) => l());

export function unlockSound() {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if (!Context) return;
  if (!context) {
    context = new Context();
    context.addEventListener("statechange", changed);
  }
  if (context.state !== "running") context.resume().then(changed, () => {});
}

export const soundReady = () => context?.state === "running";
export function onSoundChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function playAlarm(kind) {
  navigator.vibrate?.(BUZZ[kind]);
  if (!soundReady()) return;
  for (const [start, length, pitch] of PATTERNS[kind]) {
    const from = context.currentTime + 0.02 + start;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = "square";
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, from);
    volume.gain.exponentialRampToValueAtTime(kind === "mark" ? 0.12 : 0.6, from + 0.015);
    volume.gain.setValueAtTime(kind === "mark" ? 0.12 : 0.6, from + length - 0.03);
    volume.gain.exponentialRampToValueAtTime(0.0001, from + length);
    tone.connect(volume).connect(context.destination);
    tone.start(from);
    tone.stop(from + length + 0.02);
  }
}

export function startListeningForTaps() {
  for (const type of ["pointerdown", "keydown", "touchend"]) {
    window.addEventListener(type, unlockSound, { passive: true, capture: true });
  }
}
