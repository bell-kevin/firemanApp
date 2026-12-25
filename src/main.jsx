import { Component, StrictMode, useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { createStorage } from "./core/storage.js";
import { createStore } from "./core/store.js";
import { startListeningForTaps } from "./platform/alarm.js";
import { keepAwake } from "./platform/awake.js";
import { keepOfflineCopy } from "./platform/offline.js";
import { createTicker } from "./platform/ticker.js";
import "./style.css";
import { Board } from "./ui/Board.jsx";
import { Ended } from "./ui/Ended.jsx";
import { ShareButtons } from "./ui/Log.jsx";
import { Start } from "./ui/Start.jsx";

// Some browsers turn saving off, for example in a private window. The worksheet
// still works then, and says on screen that it can't save.
function openStorage() {
  try {
    const storage = createStorage(window.localStorage, window);
    storage.set("check", true);
    return storage;
  } catch {
    return {
      load: () => ({}),
      append() {
        throw new Error("This browser can't save");
      },
      remove() {},
      get: () => null,
      set() {},
    };
  }
}

const store = createStore({ storage: openStorage() });
const ticker = createTicker(store);
startListeningForTaps();
keepOfflineCopy(() => {
  const s = store.getView().incident;
  return Boolean(s && !s.endedAt);
});
navigator.storage?.persist?.().catch(() => {}); // Ask the browser not to clear the logs.

function App() {
  const view = useSyncExternalStore(store.subscribe, store.getView);
  const s = view.incident;
  const live = Boolean(s && !s.endedAt);
  useEffect(() => {
    keepAwake(live);
  }, [live]);
  if (!s) return <Start store={store} view={view} />;
  if (s.endedAt) return <Ended s={s} store={store} />;
  return <Board store={store} ticker={ticker} view={view} />;
}

// If the screen itself fails, the log is still there. Say so, and offer it.
class Rescue extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const s = store.getView().incident;
    return (
      <main className="start">
        <section className="start-box">
          <h2>The screen stopped working</h2>
          <p>Go back to your own board for now. The log is saved on this device.</p>
          <div className="tools">
            <button type="button" className="btn go" onClick={() => window.location.reload()}>
              Open it again
            </button>
          </div>
          {s && <ShareButtons s={s} store={store} />}
        </section>
      </main>
    );
  }
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Rescue>
      <App />
    </Rescue>
  </StrictMode>
);
