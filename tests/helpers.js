import { createStorage } from "../src/core/storage.js";
import { createStore } from "../src/core/store.js";
import { createClock } from "../src/core/time.js";

export const MIN = 60_000;
export const T0 = new Date(2026, 11, 24, 14, 5, 0).getTime(); // 2:05 PM on this machine

// A stand-in for the browser's local storage. `full` makes saving fail.
export function fakeArea(data = new Map()) {
  return {
    data,
    full: false,
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem(k, v) {
      if (this.full) throw new Error("QuotaExceededError");
      data.set(k, String(v));
    },
    removeItem: (k) => data.delete(k),
  };
}

// A phone whose clock the test controls. `sleep` moves the time of day but not
// the browser's own counter, which is what a locked phone does.
export function fakePhone(area = fakeArea()) {
  const phone = { wall: T0, steady: 1000, area };
  phone.pass = (ms) => {
    phone.wall += ms;
    phone.steady += ms;
  };
  phone.sleep = (ms) => {
    phone.wall += ms;
  };
  phone.setClock = (ms) => {
    phone.wall += ms;
  };
  // Opens the app, as after it was closed: only what was saved is left.
  phone.openApp = () => {
    phone.steady = Math.random() * 1000;
    const clock = createClock({ wall: () => phone.wall, steady: () => phone.steady });
    return createStore({ storage: createStorage(area, {}), clock });
  };
  return phone;
}

export const unit = (id, people = 4) => ({ id, name: id, people });

export function startedApp(units = [unit("E31"), unit("T31", 3)]) {
  const phone = fakePhone();
  const app = phone.openApp();
  app.start({ name: "House fire", address: "1000 W 2000 S", units });
  return { phone, app, board: () => app.getView().incident };
}

// Puts a crew on a card and starts its timer.
export function putToWork(app, unitId, taskId, cardId) {
  app.log("assign", { cardId, unitId, taskId });
  app.log("timerStart", { unitId });
}
