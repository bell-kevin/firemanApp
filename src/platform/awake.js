// Keeps the screen on during an incident, so the reminders can be seen and
// heard. The browser drops the request whenever the app is left, so it is asked
// for again each time the app is back in front.

let wanted = false;
let lock = null;
let state = "off"; // off, on, or refused
const listeners = new Set();

function set(next) {
  if (state === next) return;
  state = next;
  listeners.forEach((l) => l());
}

async function ask() {
  if (!wanted || lock || document.visibilityState !== "visible") return;
  if (!navigator.wakeLock) return set("refused");
  try {
    const got = await navigator.wakeLock.request("screen");
    if (!wanted) return void got.release();
    lock = got;
    set("on");
    got.addEventListener("release", () => {
      lock = null;
      set("off");
      ask();
    });
  } catch {
    set("refused"); // Usually a low battery.
  }
}

document.addEventListener("visibilitychange", ask);

export function keepAwake(on) {
  wanted = on;
  if (on) ask();
  else lock?.release();
}
export const awakeState = () => state;
export function onAwakeChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
