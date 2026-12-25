import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// Wide enough to show the whole worksheet at once. The same width is in style.css.
const wide = window.matchMedia("(min-width: 1000px)");
export const useWide = () =>
  useSyncExternalStore(
    (changed) => {
      wide.addEventListener("change", changed);
      return () => wide.removeEventListener("change", changed);
    },
    () => wide.matches
  );

export function Sheet({ title, tone = "", onClose, children, foot }) {
  const box = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
    // Only when the sheet opens and closes.
    // eslint-disable-next-line
  }, []);
  return (
    <div className="backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className={`sheet ${tone}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {foot && <footer className="sheet-foot">{foot}</footer>}
      </section>
    </div>
  );
}

// A text box that is logged once, when it is left, and not letter by letter.
export function Field({ label, value, onSave, multiline = false, ...rest }) {
  const [text, setText] = useState(value ?? "");
  const [editing, setEditing] = useState(false);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  useEffect(() => {
    if (!editing) setText(value ?? "");
  }, [value, editing]);

  function save() {
    const { text, value, onSave } = latest.current;
    const next = text.trim();
    if (next !== (value ?? "")) onSave(next);
  }
  // Closing the sheet, or leaving the app, saves what was typed.
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && save();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      save();
    };
  }, []);

  const Box = multiline ? "textarea" : "input";
  return (
    <label className="field">
      <span>{label}</span>
      <Box
        {...(multiline ? { rows: 2 } : { type: "text", enterKeyHint: "done" })}
        value={text}
        autoComplete="off"
        onFocus={() => setEditing(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setEditing(false);
          save();
        }}
        onKeyDown={(e) => e.key === "Enter" && !multiline && e.currentTarget.blur()}
        {...rest}
      />
    </label>
  );
}

// For a tap that must not happen by accident: the first tap asks for a second.
export function TwoTaps({ children, again, onConfirm, className = "" }) {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return undefined;
    const timer = setTimeout(() => setAsked(false), 4000);
    return () => clearTimeout(timer);
  }, [asked]);
  return (
    <button
      type="button"
      className={`btn ${className} ${asked ? "asked" : ""}`}
      onClick={() => {
        setAsked(!asked);
        if (asked) onConfirm();
      }}
    >
      {asked ? again : children}
    </button>
  );
}

export function Stepper({ label, value, onChange, min = 0, max = 99 }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" className="btn" aria-label={`${label}, one less`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <strong>{value}</strong>
      <button type="button" className="btn" aria-label={`${label}, one more`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

export function Choices({ label, options, value, onChange }) {
  return (
    <div className="choices" role="group" aria-label={label}>
      <span className="choices-label">{label}</span>
      <div className="choices-row">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            className="btn"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const TYPES = ["Engine", "Truck", "Ladder", "Ambulance", "Rescue", "Brush", "Tender", "Battalion"];

export function CrewForm({ onAdd, taken = [] }) {
  const [name, setName] = useState("");
  const [people, setPeople] = useState(3);
  const input = useRef(null);
  const clean = name.trim().replace(/\s+/g, " ");
  const clash = taken.some((n) => n.toLowerCase() === clean.toLowerCase());
  return (
    <form
      className="crew-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!clean || clash) return;
        onAdd({ name: clean, people });
        setName("");
        setPeople(3);
        input.current?.focus();
      }}
    >
      <div className="choices-row">
        {TYPES.map((type) => (
          <button
            key={type}
            type="button"
            className="btn"
            onClick={() => {
              setName(`${type} `);
              input.current?.focus();
            }}
          >
            {type}
          </button>
        ))}
      </div>
      <label className="field">
        <span>Crew name</span>
        <input
          ref={input}
          type="text"
          value={name}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="words"
          placeholder="Engine 31"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {clash && <p className="hint">There is already a crew called {clean}.</p>}
      <Stepper label="People" value={people} onChange={setPeople} max={20} />
      <button type="submit" className="btn go" disabled={!clean || clash}>
        Add crew
      </button>
    </form>
  );
}
