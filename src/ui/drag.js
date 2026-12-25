// Dragging with a finger or a mouse. Anything with data-drag can be picked up
// and anything with data-drop can take it. A finger has to rest for a moment
// first, so that a swipe still scrolls the list. Everything that can be dragged
// can also be done with taps.

import { useEffect, useRef } from "react";

const HOLD = 200; // ms a finger rests before the drag starts
const SLOP = 8; // px it may move before that counts as a swipe

export function useDragging(rootRef, onDrop) {
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let drag = null;

    function begin() {
      drag.active = true;
      const box = drag.source.getBoundingClientRect();
      const ghost = drag.source.cloneNode(true);
      ghost.classList.add("ghost");
      ghost.style.width = `${box.width}px`;
      ghost.removeAttribute("data-drag");
      document.body.append(ghost);
      drag.ghost = ghost;
      drag.dx = drag.x - box.left;
      drag.dy = drag.y - box.top;
      drag.source.classList.add("dragged");
      document.body.classList.add("dragging");
      navigator.vibrate?.(20);
      move();
    }

    function targetAt(x, y) {
      const found = document.elementsFromPoint(x, y).find((el) => !drag.ghost.contains(el));
      const target = found?.closest("[data-drop]");
      return target && root.contains(target) && target !== drag.source ? target : null;
    }

    function move() {
      drag.ghost.style.transform = `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px)`;
      const target = targetAt(drag.x, drag.y);
      if (target !== drag.target) {
        drag.target?.classList.remove("drop-here");
        target?.classList.add("drop-here");
        drag.target = target;
      }
      // Near the edge of a list, scroll it.
      for (const el of document.elementsFromPoint(drag.x, drag.y)) {
        if (el.scrollHeight <= el.clientHeight + 4) continue;
        const box = el.getBoundingClientRect();
        if (drag.y < box.top + 28) el.scrollTop -= 8;
        else if (drag.y > box.bottom - 28) el.scrollTop += 8;
        break;
      }
    }

    function finish(dropped) {
      if (!drag) return;
      clearTimeout(drag.timer);
      const { active, source, target, ghost } = drag;
      const payload = source.dataset.drag;
      drag = null;
      if (!active) return;
      ghost.remove();
      source.classList.remove("dragged");
      target?.classList.remove("drop-here");
      document.body.classList.remove("dragging");
      // The tap that ends a drag must not also press the button underneath.
      const swallow = (e) => {
        e.stopPropagation();
        e.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 50);
      if (dropped && target) drop.current(payload, target.dataset.drop);
    }

    const down = (e) => {
      if (drag || e.button > 0 || !e.isPrimary) return;
      const source = e.target.closest("[data-drag]");
      if (!source || !root.contains(source)) return;
      drag = { source, id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY };
      if (e.pointerType !== "mouse") {
        drag.timer = setTimeout(begin, HOLD);
        drag.waiting = true;
      }
    };
    const moved = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.active) return move();
      const far = Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > SLOP;
      if (!far) return;
      if (drag.waiting) finish(false);
      else begin();
    };
    const up = (e) => drag && e.pointerId === drag.id && finish(true);
    const cancel = (e) => drag && e.pointerId === drag.id && finish(false);
    const noScroll = (e) => drag?.active && e.cancelable && e.preventDefault();
    const noMenu = (e) => e.target.closest?.("[data-drag]") && e.preventDefault();

    root.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", moved);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    root.addEventListener("touchmove", noScroll, { passive: false });
    root.addEventListener("contextmenu", noMenu);
    return () => {
      finish(false);
      root.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", moved);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      root.removeEventListener("touchmove", noScroll);
      root.removeEventListener("contextmenu", noMenu);
    };
  }, [rootRef]);
}
