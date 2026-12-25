import { useRef, useState, type TouchEvent } from "react";

export function swipeDirection(dx: number, dy: number, elapsed: number) {
  if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5 || elapsed > 850)
    return 0;
  return dx < 0 ? 1 : -1;
}

export function useSwipe(
  index: number,
  count: number,
  onChange: (index: number) => void,
) {
  const gesture = useRef<{
    x: number;
    y: number;
    time: number;
    scroll: HTMLElement | null;
  }>();
  const [shift, setShift] = useState(0);
  const finish = () => {
    gesture.current = undefined;
    setShift(0);
  };
  return {
    shift,
    handlers: {
      onTouchStart: (e: TouchEvent) => {
        if (e.touches.length !== 1) {
          finish();
          return;
        }
        const target = e.target as HTMLElement;
        if (target.closest("input,textarea,select,button,[data-no-swipe]")) {
          finish();
          return;
        }
        const touch = e.touches[0];
        gesture.current = {
          x: touch.clientX,
          y: touch.clientY,
          time: performance.now(),
          scroll: target.closest<HTMLElement>("[data-scroll-x]"),
        };
      },
      onTouchMove: (e: TouchEvent) => {
        const g = gesture.current;
        if (!g || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - g.x,
          dy = e.touches[0].clientY - g.y;
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 12) {
          finish();
          return;
        }
        const scroll = g.scroll;
        if (
          scroll &&
          scroll.scrollWidth > scroll.clientWidth + 2 &&
          ((dx < 0 &&
            scroll.scrollLeft < scroll.scrollWidth - scroll.clientWidth - 2) ||
            (dx > 0 && scroll.scrollLeft > 2))
        ) {
          finish();
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) * 1.5)
          setShift(Math.max(-42, Math.min(42, dx * 0.25)));
      },
      onTouchEnd: (e: TouchEvent) => {
        const g = gesture.current;
        if (!g) return;
        const touch = e.changedTouches[0],
          direction = swipeDirection(
            touch.clientX - g.x,
            touch.clientY - g.y,
            performance.now() - g.time,
          );
        if (direction)
          onChange(Math.max(0, Math.min(count - 1, index + direction)));
        finish();
      },
      onTouchCancel: finish,
    },
  };
}
