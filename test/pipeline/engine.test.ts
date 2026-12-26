import { describe, expect, it } from 'vitest';
import { predictionQuality, rateEvents, type RatedEvent } from '../../pipeline/rate/engine.ts';
import type { Settings } from '../../pipeline/rate/glicko2.ts';

const settings: Settings = { tau: 0.5, driftPerMonth: 35, initial: { rating: 1500, rd: 350, volatility: 0.06 } };
const DAY = 86_400;
const event = (id: string, day: number, ...sets: [string, string][]): RatedEvent => ({ id, start: day * DAY, sets });

describe('rateEvents', () => {
  it('ranks players by who beat whom', () => {
    const ratings = rateEvents([event('1', 1, ['a', 'b'], ['b', 'c'], ['a', 'c'])], settings);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ratings.get(id)!.rating);
    expect(a).toBeGreaterThan(b!);
    expect(b).toBeGreaterThan(c!);
  });

  it('gives the same result whatever order the sets of one event are listed in', () => {
    const sets: [string, string][] = [['a', 'b'], ['b', 'c'], ['c', 'a'], ['a', 'd']];
    const one = rateEvents([event('1', 1, ...sets)], settings);
    const other = rateEvents([event('1', 1, ...sets.toReversed())], settings);
    for (const id of ['a', 'b', 'c', 'd']) expect(one.get(id)!.rating).toBeCloseTo(other.get(id)!.rating, 8);
  });

  it('uses the ratings people arrived with, including the effect of a break', () => {
    const seen: number[] = [];
    rateEvents([event('1', 0, ['a', 'b']), event('2', 300, ['a', 'b'])], settings, ({ changes }) => seen.push(changes.get('a')!.before.rd));
    const afterFirst = rateEvents([event('1', 0, ['a', 'b'])], settings).get('a')!.rd;
    expect(seen[0]).toBe(350);
    expect(seen[1]).toBeGreaterThan(afterFirst);
  });

  it('reports the last time each player was seen', () => {
    const ratings = rateEvents([event('1', 1, ['a', 'b']), event('2', 9, ['a', 'c'])], settings);
    expect(ratings.get('a')!.lastPlayed).toBe(9 * DAY);
    expect(ratings.get('b')!.lastPlayed).toBe(DAY);
  });
});

describe('predictionQuality', () => {
  it('beats guessing when results are consistent, and skips players it has never seen', () => {
    const events = Array.from({ length: 12 }, (_, i) => event(String(i), i * 7, ['a', 'b'], ['b', 'c'], ['a', 'c']));
    const quality = predictionQuality(events, settings, 30 * DAY);
    expect(quality.accuracy).toBe(1);
    expect(quality.logLoss).toBeLessThan(Math.LN2);
    expect(predictionQuality([event('1', 1, ['a', 'b'])], settings, 0).sets).toBe(0);
  });
});
