// Every time in an incident is a plain timestamp, and every timer is "now minus
// the moment it started". Nothing counts ticks, so a timer is still right after
// the screen locks, the app is closed or the phone restarts.

const pad = (n) => String(n).padStart(2, "0");

export function formatClock(t, { seconds = false } = {}) {
  const d = new Date(t);
  const h = d.getHours();
  const time = `${h % 12 || 12}:${pad(d.getMinutes())}`;
  return `${time}${seconds ? `:${pad(d.getSeconds())}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export function formatDate(t) {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

// 00:25:00, as the worksheet has always shown it.
export function formatElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

// 25:00, or 1:05:00 after the first hour. Shorter, so a card can show it large.
// Minutes that somebody typed: a whole number, or null for anything else.
export function parseMinutes(text) {
  const clean = String(text).trim();
  return /^\d{1,3}$/.test(clean) ? Number(clean) : null;
}

export function formatTimer(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return `${h ? `${h}:${pad(m)}` : pad(m)}:${pad(s % 60)}`;
}

// The app's clock follows the phone's clock, with one difference: it never runs
// backwards. If someone sets the phone back, or it corrects itself, the timers
// carry on from where they were.
//
// A jump forward can't be told apart from a phone that slept, so it is believed.
// That errs on the safe side: an alert comes early and never late.
export function createClock({
  wall = () => Date.now(),
  steady = () => globalThis.performance?.now?.() ?? Date.now(),
} = {}) {
  let offset = 0;
  let lastWall = wall();
  let lastSteady = steady();
  let last = lastWall;
  let setBack = false;

  function now() {
    const w = wall();
    const s = steady();
    const wentBack = s - lastSteady - (w - lastWall);
    if (wentBack > 1500) {
      offset += wentBack;
      setBack = true;
    }
    lastWall = w;
    lastSteady = s;
    last = Math.max(last, Math.round(w + offset));
    return last;
  }

  return {
    now,
    // After a restart, never report a time before the last thing that was logged.
    notBefore(t) {
      const behind = t - now();
      if (behind > 0) {
        offset += behind;
        last = t;
        if (behind > 1500) setBack = true;
      }
    },
    // True once after the phone's clock was found to have gone backwards.
    takeSetBack() {
      const was = setBack;
      setBack = false;
      return was;
    },
    // A new incident starts on the phone's own time.
    reset() {
      offset = 0;
      setBack = false;
      lastWall = wall();
      lastSteady = steady();
      last = lastWall;
    },
  };
}
