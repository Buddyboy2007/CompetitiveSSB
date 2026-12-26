import { describe, expect, it } from 'vitest';
import { afterBreak, expectedScore, update, type Rating, type Settings } from '../../pipeline/rate/glicko2.ts';

const settings: Settings = { tau: 0.5, driftPerMonth: 35, initial: { rating: 1500, rd: 350, volatility: 0.06 } };
const at = (rating: number, rd: number): Rating => ({ rating, rd, volatility: 0.06 });
const MONTH = 30 * 86_400;

describe('update', () => {
  it("matches the worked example in Glickman's paper", () => {
    const after = update(at(1500, 200), [
      { opponent: at(1400, 30), score: 1 },
      { opponent: at(1550, 100), score: 0 },
      { opponent: at(1700, 300), score: 0 },
    ], settings);
    expect(after.rating).toBeCloseTo(1464.06, 1);
    expect(after.rd).toBeCloseTo(151.52, 1);
    expect(after.volatility).toBeCloseTo(0.05999, 4);
  });

  it('leaves the rating alone when nothing was played', () => {
    const player = at(1700, 80);
    expect(update(player, [], settings)).toBe(player);
  });

  it('pays more for beating a stronger opponent', () => {
    const gain = (opponent: number) => update(at(1800, 80), [{ opponent: at(opponent, 80), score: 1 }], settings).rating - 1800;
    expect(gain(2200)).toBeGreaterThan(gain(1800));
    expect(gain(1800)).toBeGreaterThan(gain(1400));
    expect(gain(1400)).toBeGreaterThan(0);
  });

  it('moves two equal players by the same amount in opposite directions', () => {
    const won = update(at(1500, 100), [{ opponent: at(1500, 100), score: 1 }], settings);
    const lost = update(at(1500, 100), [{ opponent: at(1500, 100), score: 0 }], settings);
    expect(won.rating - 1500).toBeCloseTo(1500 - lost.rating, 6);
  });

  it('becomes surer with every result and never less sure than a newcomer', () => {
    expect(update(at(1500, 350), [{ opponent: at(1500, 50), score: 1 }], settings).rd).toBeLessThan(350);
    const erratic: Rating = { rating: 1500, rd: 350, volatility: 5 };
    expect(update(erratic, [{ opponent: at(3000, 350), score: 0 }], settings).rd).toBeLessThanOrEqual(350);
  });

  it('raises volatility after a string of surprises', () => {
    const results = Array.from({ length: 8 }, () => ({ opponent: at(2300, 40), score: 1 as const }));
    expect(update(at(1500, 60), results, settings).volatility).toBeGreaterThan(0.06);
  });
});

describe('afterBreak', () => {
  it('makes a rating less certain the longer the break, up to a newcomer', () => {
    expect(afterBreak(at(2000, 60), 0, settings).rd).toBe(60);
    expect(afterBreak(at(2000, 60), 4 * MONTH, settings).rd).toBeCloseTo(Math.hypot(60, 70), 6);
    expect(afterBreak(at(2000, 60), 5000 * MONTH, settings).rd).toBe(350);
  });

  it('does not change the rating itself, and ignores a clock running backwards', () => {
    expect(afterBreak(at(2000, 60), 12 * MONTH, settings).rating).toBe(2000);
    expect(afterBreak(at(2000, 60), -MONTH, settings).rd).toBe(60);
  });
});

describe('expectedScore', () => {
  it('is even for equal players and adds up to one', () => {
    expect(expectedScore(at(1500, 50), at(1500, 200))).toBe(0.5);
    expect(expectedScore(at(1900, 50), at(1600, 90)) + expectedScore(at(1600, 90), at(1900, 50))).toBeCloseTo(1, 10);
  });

  it('is less sure of itself when the ratings are uncertain', () => {
    expect(expectedScore(at(1900, 40), at(1600, 40))).toBeGreaterThan(expectedScore(at(1900, 250), at(1600, 250)));
  });
});
