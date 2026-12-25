import { useEffect, useRef, useState } from "react";

const SHOW = 8000;

// Says what the last tap did, and lets it be taken back.
export function Toast({ s, store }) {
  const last = s.log.at(-1);
  const [shown, setShown] = useState(null);
  const seen = useRef(last?.id);
  useEffect(() => {
    if (!last || last.id === seen.current) return undefined;
    seen.current = last.id;
    if (last.type === "ack" || last.type === "clock") return undefined;
    setShown(last);
    const timer = setTimeout(() => setShown(null), SHOW);
    return () => clearTimeout(timer);
  }, [last]);
  if (!shown) return null;
  const undo = s.canUndo?.id === shown.id;
  return (
    <div className="toast" role="status">
      <span>{shown.text}</span>
      {undo && (
        <button type="button" className="btn" onClick={() => store.undo()}>
          Undo
        </button>
      )}
    </div>
  );
}
