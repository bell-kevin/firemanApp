// Saves each entry under a key of its own in the browser's local storage.
// Adding an entry never touches the ones before it, so a phone that dies in the
// middle of a save can lose the newest entry but not the rest of the incident.

const PREFIX = "fit1";
const entryKey = (incident, event) => `${PREFIX}|log|${incident}|${event.id}`;

export function createStorage(area = globalThis.localStorage, target = globalThis) {
  function parse(raw) {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function readEntry(key, raw) {
    const [prefix, kind, incident] = String(key).split("|");
    if (prefix !== PREFIX || kind !== "log" || !incident) return null;
    const event = parse(raw);
    if (!event || typeof event.t !== "number" || !event.type || !event.id) return null;
    return { incident, event };
  }

  return {
    load() {
      const incidents = {};
      for (let i = 0; i < area.length; i++) {
        const key = area.key(i);
        const entry = readEntry(key, area.getItem(key));
        if (entry) (incidents[entry.incident] ??= []).push(entry.event);
      }
      return incidents;
    },
    append(incident, event) {
      area.setItem(entryKey(incident, event), JSON.stringify(event));
    },
    remove(incident) {
      const keys = [];
      for (let i = 0; i < area.length; i++) keys.push(area.key(i));
      for (const key of keys) if (key.startsWith(`${PREFIX}|log|${incident}|`)) area.removeItem(key);
    },
    get(key) {
      return parse(area.getItem(`${PREFIX}|${key}`));
    },
    set(key, value) {
      area.setItem(`${PREFIX}|${key}`, JSON.stringify(value));
    },
    // The same incident open in two tabs stays one incident.
    onChange(callback) {
      target.addEventListener?.("storage", (e) => {
        if (!e.key || !e.newValue) return;
        const entry = readEntry(e.key, e.newValue);
        if (entry) callback(entry.incident, entry.event);
      });
    },
  };
}
