// The browser timestamps each frame before running its callbacks.
// Measure elapsed time only between frame timestamps, including at startup.
export function createFrameClock() {
  let last: number | undefined;
  let pending = 0;
  return (now: number) => {
    const elapsed = Math.max(0, Math.min(100, now - (last ?? now)));
    last = now;
    pending += elapsed * 0.06;
    const ticks = Math.floor(pending);
    pending -= ticks;
    return ticks;
  };
}
