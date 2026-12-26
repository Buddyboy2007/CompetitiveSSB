import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ratingTicks, timeTicks } from '../chart-scale.ts';
import { formatDate } from '../format.ts';

export interface ChartPoint {
  /** Unix seconds */
  time: number;
  rating: number;
  event: string;
}

export interface ChartSeries {
  name: string;
  /** Oldest first */
  points: ChartPoint[];
}

const HEIGHT = 260;
const PAD = { top: 16, right: 52, bottom: 28, left: 44 };

const lastBefore = (points: ChartPoint[], time: number) => points.findLast((p) => p.time <= time);

export function RatingChart({ series }: { series: ChartSeries[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(260, entry.contentRect.width)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const times = useMemo(() => [...new Set(series.flatMap((s) => s.points.map((p) => p.time)))].sort((a, b) => a - b), [series]);
  const ratings = series.flatMap((s) => s.points.map((p) => p.rating));
  const ticks = ratingTicks(Math.min(...ratings), Math.max(...ratings));
  const [low, high] = [ticks[0]!, ticks.at(-1)!];
  const [from, to] = [times[0]!, times.at(-1)!];
  const x = (time: number) => (to > from ? PAD.left + ((time - from) / (to - from)) * (width - PAD.left - PAD.right) : (width + PAD.left - PAD.right) / 2);
  const y = (rating: number) => HEIGHT - PAD.bottom - ((rating - low) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const pointer = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let best = 0;
    times.forEach((t, i) => Math.abs(x(t) - pointer) < Math.abs(x(times[best]!) - pointer) && (best = i));
    setActive(best);
  };
  const last = times.length - 1;
  const onKey = (event: KeyboardEvent) => {
    const now = active ?? last;
    const next = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: last, PageUp: now - 10, PageDown: now + 10 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, next)));
  };

  const time = times[active ?? last]!;
  const readout = series.map((s) => ({ name: s.name, point: lastBefore(s.points, time) }));
  const eventNames = [...new Set(series.flatMap((s) => s.points.filter((p) => p.time === time).map((p) => p.event)))];
  const spoken = `${formatDate(time)}, ${eventNames[0]}: ${readout.filter((r) => r.point).map((r) => `${r.name} ${r.point!.rating}`).join(', ')}`;
  const left = x(time);

  return (
    <div className="chart">
      {series.length > 1 && (
        <ul className="legend">
          {series.map((s, i) => (
            <li key={s.name}>
              <i className={`key series-${i + 1}`} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={box}
        className="chart-box"
        role="slider"
        tabIndex={0}
        aria-label={`Rating history of ${series.map((s) => s.name).join(' and ')}`}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={active ?? last}
        aria-valuetext={spoken}
        onKeyDown={onKey}
        onFocus={() => setActive((a) => a ?? last)}
        onBlur={() => setActive(null)}
      >
        <svg width={width} height={HEIGHT} aria-hidden="true" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setActive(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="tick" x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {t.toLocaleString('en-US')}
              </text>
            </g>
          ))}
          {timeTicks(from, to, Math.floor((width - PAD.left - PAD.right) / 54)).map((t) => (
            <text key={t.time} className="tick" x={x(t.time)} y={HEIGHT - 8} textAnchor="middle">
              {t.label}
            </text>
          ))}
          {active !== null && <line className="crosshair" x1={left} x2={left} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          {series.map((s, i) => (
            <g key={s.name} className={`series-${i + 1}`}>
              <polyline className="line" points={s.points.map((p) => `${x(p.time).toFixed(1)},${y(p.rating).toFixed(1)}`).join(' ')} />
              <circle className="dot" cx={x(s.points.at(-1)!.time)} cy={y(s.points.at(-1)!.rating)} r={4} />
              {active !== null && readout[i]!.point && <circle className="dot" cx={x(readout[i]!.point!.time)} cy={y(readout[i]!.point!.rating)} r={5} />}
              {series.length === 1 && (
                <text className="end-label" x={x(s.points.at(-1)!.time) + 9} y={y(s.points.at(-1)!.rating)} dy="0.32em">
                  {s.points.at(-1)!.rating}
                </text>
              )}
            </g>
          ))}
        </svg>
        {active !== null && (
          <div className="tooltip" style={left > width / 2 ? { right: width - left + 12 } : { left: left + 12 }}>
            {readout.map((r, i) => (
              <p key={r.name}>
                {series.length > 1 && <i className={`key series-${i + 1}`} />}
                <strong>{r.point?.rating ?? '–'}</strong>
                {series.length > 1 && ` ${r.name}`}
              </p>
            ))}
            <p className="muted">{formatDate(time)}</p>
            {eventNames.map((name) => (
              <p key={name} className="muted">
                {name}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
