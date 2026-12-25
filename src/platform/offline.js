// The page's side of the offline copy (see src/offline/worker.js), and
// installing the app from the browser.

let state = { saved: false, update: null, install: null };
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

// `isBusy` says whether an incident is on. A newer version is only put to use
// when none is. It takes over by itself in one case: the app was just opened
// from an older copy and nobody has touched the screen yet. Otherwise the first
// screen offers it, because reloading would throw away what is being typed.
export async function keepOfflineCopy(isBusy) {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  const openedAt = Date.now();
  const hadCopy = Boolean(navigator.serviceWorker.controller);
  if (hadCopy) set({ saved: true });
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
  function follow(worker) {
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && navigator.serviceWorker.controller) newer(worker);
      if (worker.state === "activated") set({ saved: true });
    });
  }

  try {
    const registration = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
    if (registration.active) set({ saved: true });
    if (registration.waiting && hadCopy) newer(registration.waiting);
    if (registration.installing) follow(registration.installing);
    registration.addEventListener("updatefound", () => follow(registration.installing));
    const look = () => document.visibilityState === "visible" && registration.update().catch(() => {});
    document.addEventListener("visibilitychange", look);
  } catch {
    // No copy could be made. The start screen keeps saying so.
  }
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
