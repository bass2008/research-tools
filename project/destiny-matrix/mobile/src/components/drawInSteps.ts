import { useEffect, useState } from 'react';

// A long page drawn at once stalled the first frames after it arrived (an article: 240 ms frames). Its parts follow one
// by one, 90 ms apart, and wait while a finger scrolls: a part mounted under a moving finger stalled the scroll.
// `floor` draws everything up to a part at once (one chosen in the contents, an anchor to scroll to).
export function useDrawInSteps(total: number, scrolled: { current: number }, { start = 1, floor = 0, active = true } = {}) {
  const [drawn, setDrawn] = useState(start);
  const shown = Math.min(total, Math.max(drawn, floor));
  useEffect(() => {
    if (!active || shown >= total) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => { timer = Date.now() - scrolled.current < 350 ? setTimeout(next, 150) : setTimeout(() => setDrawn(Math.min(total, shown + 1)), 0); };
    timer = setTimeout(next, 90);
    return () => clearTimeout(timer);
  }, [shown, total, active, scrolled]);
  return shown;
}
