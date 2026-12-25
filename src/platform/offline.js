// The page's side of the offline copy (see src/offline/worker.js), and
// installing the app from the browser.

// `copy` is how the offline copy is doing: saving, saved, failed, or never when
// this browser has no way to keep one.
let state = { copy: "saving", update: null, retry: null, install: null };
const listeners = new Set();
function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const offlineState = () => state;
export function onOfflineChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const LATE = 30_000; // Saving takes a second or two. After this it is stuck.

// `isBusy` says whether an incident is on. A newer version is only put to use
// when none is. It takes over by itself in one case: the app was just opened
// from an older copy and nobody has touched the screen yet. Otherwise the first
// screen offers it, because reloading would throw away what is being typed.
export async function keepOfflineCopy(isBusy) {
  if (!import.meta.env.PROD) return;
  if (!("serviceWorker" in navigator)) return set({ copy: "never" });
  const openedAt = Date.now();
  const hadCopy = Boolean(navigator.serviceWorker.controller);
  if (hadCopy) set({ copy: "saved" });
  let touched = false;
  for (const type of ["pointerdown", "keydown"]) {
    window.addEventListener(type, () => (touched = true), { capture: true, once: true });
  }

  function newer(worker) {
    const apply = () => {
      navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
      worker.postMessage("use-new-version");
    };
    if (hadCopy && !touched && !isBusy() && Date.now() - openedAt < 3000) apply();
    else set({ update: apply });
  }
  const followed = new WeakSet();
  function follow(worker) {
    if (!worker || followed.has(worker)) return;
    followed.add(worker);
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && navigator.serviceWorker.controller) newer(worker);
      if (worker.state === "redundant") failed(); // One of the files didn't arrive.
    });
  }
  // A copy that is already here is still good when a newer one fails.
  function failed() {
    if (state.copy !== "saved") set({ copy: "failed", retry: save });
  }

  let registration = null;
  let late = null;
  async function save() {
    if (state.copy !== "saved") set({ copy: "saving", retry: null });
    clearTimeout(late);
    late = setTimeout(failed, LATE);
    try {
      const now = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
      if (now.waiting && hadCopy) newer(now.waiting);
      follow(now.installing);
      if (now !== registration) now.addEventListener("updatefound", () => follow(now.installing));
      registration = now;
    } catch {
      failed(); // No signal, or a browser that doesn't allow it.
    }
  }

  // Settles once a copy with every file is there, however it got there.
  navigator.serviceWorker.ready.then(
    () => {
      clearTimeout(late);
      set({ copy: "saved", retry: null });
    },
    () => {}
  );
  const again = () => state.copy === "failed" && save();
  window.addEventListener("online", again);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (state.copy === "saved") registration?.update().catch(() => {});
    else again();
  });
  await save();
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  set({
    install: async () => {
      set({ install: null });
      await event.prompt();
    },
  });
});

export const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
