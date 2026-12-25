// Tells the screen that time has passed. It only says "look at the clock
// again": the timers themselves are never counted here, so a tick that comes
// late, or not at all while the phone sleeps, changes nothing.

import { useSyncExternalStore } from "react";

export function createTicker(store) {
  const listeners = new Set();
  const ticker = {
    time: store.now(),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  let second = 0;
  function look() {
    ticker.time = store.now();
    const now = Math.floor(ticker.time / 1000);
    if (now !== second) {
      second = now;
      store.tick();
    }
    for (const listener of listeners) listener();
  }
  setInterval(look, 250);
  // The moment the app is back in front, don't wait for the next tick.
  document.addEventListener("visibilitychange", look);
  window.addEventListener("focus", look);
  window.addEventListener("pageshow", look);
  store.subscribe(look);
  return ticker;
}

// Re-renders a component only when what it shows has changed. `read` gets the
// time and must return text, a number or a yes or no.
export function useTicking(ticker, read) {
  return useSyncExternalStore(ticker.subscribe, () => read(ticker.time));
}
