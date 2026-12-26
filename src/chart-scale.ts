/** Round steps that give about four gridlines. */
export function ratingTicks(low: number, high: number): number[] {
  const step = [50, 100, 200, 250, 500, 1000].find((s) => (high - low) / s <= 5) ?? 2000;
  const ticks: number[] = [];
  const first = Math.floor(low / step) * step;
  const top = Math.max(first + step, Math.ceil(high / step) * step); // two lines at least, even when the rating never moved
  for (let t = first; t <= top; t += step) ticks.push(t);
  return ticks;
}

export function timeTicks(from: number, to: number, room: number): { time: number; label: string }[] {
  const ticks: { time: number; label: string }[] = [];
  const start = new Date(from * 1000);
  const years = (to - from) / (365 * 86_400);
  if (years > 1.5)
    for (let y = start.getUTCFullYear() + 1; Date.UTC(y, 0, 1) / 1000 <= to; y++) ticks.push({ time: Date.UTC(y, 0, 1) / 1000, label: String(y) });
  else
    for (let m = start.getUTCMonth() + 1; ; m++) {
      const time = Date.UTC(start.getUTCFullYear(), m, 1) / 1000;
      if (time > to) break;
      ticks.push({ time, label: new Date(time * 1000).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }) });
    }
  const every = Math.max(1, Math.ceil(ticks.length / Math.max(1, room)));
  return ticks.filter((_, i) => i % every === 0);
}
