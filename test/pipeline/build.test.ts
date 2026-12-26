import { describe, expect, it } from 'vitest';
import { buildSite, seasonEnd, seasonOf, topCharacters, type BuildInput, type EventInfo } from '../../pipeline/rate/build.ts';
import { shardOf } from '../../src/shared.ts';

const DAY = 86_400;
const START = Date.UTC(2026, 0, 5) / 1000;

/** `weeks` events where "ace" beats "mid" and "low", and "mid" beats "low". "gone" plays only the first four. */
function input(weeks: number, extra: Partial<BuildInput> = {}): BuildInput {
  const events = Array.from({ length: weeks }, (_, i) => ({
    id: `e${i}`,
    start: START + i * 14 * DAY,
    sets: [['ace', 'mid'], ['mid', 'low'], ['ace', 'low'], ...(i < 4 ? [['gone', 'low'], ['ace', 'gone']] : []), ...(i === 0 ? [['ace', 'once']] : [])] as [string, string][],
  }));
  const info = new Map<string, EventInfo>(events.map((e, i) => [e.id, {
    tournament: `Weekly ${i}`, name: 'Singles', place: 'Santiago, Chile', entrants: 64, path: `weekly-${i}/event/singles`,
    entries: new Map([['ace', { place: 1, seed: 2 }]]), details: e.sets.map(() => ({ score: '3-1', round: 'Pools' })),
  }]));
  const names = ['ace', 'mid', 'low', 'gone', 'once'];
  return {
    game: 'ultimate', maxRd: 350, events, info, characters: new Map([['ace', ['Fox', 'Falco']]]), addedByHand: [],
    players: new Map(names.map((n) => [n, { tag: n.toUpperCase(), country: 'CL', state: null }])), ...extra,
  };
}
const self = { game: 'ultimate', id: 'by-hand-x', tag: 'X', country: 'CL', characters: ['Ganondorf', 'Roy', 'Kazuya'], wins: 518, losses: 28, rating: 2500, active: true, note: 'hello' };

describe('buildSite', () => {
  it('lists players by rating with their full record', () => {
    const { rankings } = buildSite(input(20));
    const ratings = rankings.players.map((p) => p[7]);
    expect(rankings.players[0]![1]).toBe('ACE');
    expect(rankings.players.at(-1)![1]).toBe('LOW');
    expect(ratings).toEqual(ratings.toSorted((a, b) => b - a));
    const ace = rankings.players[0]!;
    expect([ace[5], ace[6]]).toEqual([45, 0]);
    expect(ace[4].map((c) => rankings.characters[c])).toEqual(['Fox', 'Falco']);
    expect(ace[11]).toBe(20);
  });

  it('leaves out players with too few events or a rating that is still too uncertain', () => {
    const listed = (build: BuildInput) => buildSite(build).rankings.players.map((p) => p[0]);
    expect(listed(input(20)).toSorted()).toEqual(['ace', 'gone', 'low', 'mid']);
    expect(listed(input(20, { maxRd: 1 }))).toEqual([]);
  });

  it('marks players inactive six months after their last event, and gives them a wider range', () => {
    const { rankings } = buildSite(input(30));
    const row = (id: string) => rankings.players.find((p) => p[0] === id)!;
    expect(row('ace')[10]).toBe(1);
    expect(row('gone')[10]).toBe(0);
    expect(row('gone')[8]!).toBeGreaterThan(row('ace')[8]!);
  });

  it('works out the three-month change, or nothing for a player who is new', () => {
    const long = buildSite(input(20)).rankings.players[0]!;
    expect(long[9]).toEqual(expect.any(Number));
    expect(buildSite(input(5)).rankings.players[0]![9]).toBeNull();
  });

  it('places an added-by-hand player by the rating given, without touching anyone else', () => {
    const without = buildSite(input(20)).rankings.players;
    const { rankings, shards } = buildSite(input(20, { addedByHand: [self] }));
    const row = rankings.players.find((p) => p[0] === 'by-hand-x')!;
    expect(row).toEqual(['by-hand-x', 'X', 'CL', null, expect.any(Array), 518, 28, 2500, null, null, 1, null]);
    expect(row[4].map((c) => rankings.characters[c])).toEqual(['Ganondorf', 'Roy', 'Kazuya']);
    expect(rankings.addedByHand).toEqual({ 'by-hand-x': { note: 'hello', limit: null, tournaments: [] } });
    expect(rankings.players.filter((p) => p[0] !== 'by-hand-x').map((p) => [p[0], p[7]])).toEqual(without.map((p) => [p[0], p[7]]));
    expect(without).toHaveLength(4);
    expect(shards.some((s) => 'by-hand-x' in s.players)).toBe(false);
    expect(buildSite(input(20, { addedByHand: [{ ...self, game: 'melee' }] })).rankings.addedByHand).toEqual({});
  });

  it('keeps the tournaments given with an entry apart from the real ones', () => {
    const tournaments = [{ name: 'Made-up 1', date: '2025-01-01', entrants: 64, place: 33, rating: 900 }, { name: 'Made-up 2', date: '2026-01-01', entrants: 70, place: 2, rating: 2500 }];
    const { rankings, events, shards } = buildSite(input(20, { addedByHand: [{ ...self, tournaments }] }));
    expect(rankings.addedByHand['by-hand-x']!.tournaments).toEqual([['Made-up 1', Date.UTC(2025, 0, 1) / 1000, 64, 33, 900], ['Made-up 2', Date.UTC(2026, 0, 1) / 1000, 70, 2, 2500]]);
    expect(rankings.players.find((p) => p[0] === 'by-hand-x')![11]).toBe(2);
    expect(events).toEqual(buildSite(input(20)).events);
    expect(shards.some((s) => 'by-hand-x' in s.players)).toBe(false);
    const build = (entry: object) => () => buildSite(input(5, { addedByHand: [{ ...self, tournaments, ...entry }] }));
    expect(build({ rating: 2400 })).toThrow(/last tournament has to match the rating/);
    expect(build({ rating: undefined, ratingUnder: 1000 })).toThrow(/has to match/);
    expect(build({ rating: undefined, ratingOver: 2400 })).not.toThrow();
    expect(build({ tournaments: tournaments.toReversed() })).toThrow(/oldest first/);
  });

  it('takes a limit instead of a rating, with no record, for someone who stopped', () => {
    const low = { game: 'ultimate', id: 'low', tag: 'Low', country: null, characters: ['Inkling'], ratingUnder: 1000, active: false };
    const level = { ...low, id: 'z-level', ratingUnder: undefined, rating: 1000 };
    const { rankings } = buildSite(input(20, { addedByHand: [low, level] }));
    expect(rankings.players.find((p) => p[0] === 'low')).toEqual(['low', 'Low', null, null, expect.any(Array), null, null, 1000, null, null, 0, null]);
    expect(rankings.addedByHand.low).toEqual({ note: null, limit: 'under', tournaments: [] });
    const order = rankings.players.map((p) => p[0]);
    expect(order.indexOf('z-level')).toBeLessThan(order.indexOf('low'));
    const high = { ...low, id: 'z-high', ratingUnder: undefined, ratingOver: 1000 };
    const both = buildSite(input(20, { addedByHand: [level, high] })).rankings;
    expect(both.addedByHand['z-high']!.limit).toBe('over');
    expect(both.players.findIndex((p) => p[0] === 'z-high')).toBeLessThan(both.players.findIndex((p) => p[0] === 'z-level'));
    expect(() => buildSite(input(5, { addedByHand: [{ ...low, ratingUnder: undefined }] }))).toThrow(/needs a rating/);
  });

  it("stores each player's events and sets newest first, with tags for unlisted opponents", () => {
    const { shards, events, rankings } = buildSite(input(20));
    const shard = shards[shardOf('ace')]!;
    const ace = shard.players.ace!;
    expect(ace.events).toHaveLength(20);
    expect(events[ace.events[0]![0]]![0]).toBe('Weekly 19');
    expect(ace.events[0]!.slice(1, 3)).toEqual([1, 2]);
    expect(ace.events[0]![3]).toBe(rankings.players[0]![7]);
    expect(ace.sets.at(-1)!.slice(3)).toEqual([1, '3-1', 'Pools']);
    expect(shard.tags.once).toBe('ONCE');
    expect(shard.tags.mid).toBeUndefined();
  });

  it('leaves out ratings and changes from before they settled', () => {
    const { shards } = buildSite(input(20));
    const ace = shards[shardOf('ace')]!.players.ace!;
    const oldestFirst = ace.events.toReversed();
    expect(oldestFirst[0]![4]).toBeNull(); // arrived as an unknown
    expect(ace.sets.at(-1)![2]).toBeNull(); // and so did the first opponent
    const settled = oldestFirst.slice(2);
    settled.forEach((e, i) => i && expect(e[3]! - e[4]!).toBe(settled[i - 1]![3])); // each change starts from the last rating
  });

  it('names the bracket only when a tournament had several', () => {
    const base = input(4);
    base.info.set('e1', { ...base.info.get('e1')!, tournament: 'Weekly 0', name: 'Pre-event', path: 'weekly-0/event/pre-event' });
    expect(buildSite(base).events.map((e) => e.slice(0, 2))).toEqual([['Weekly 0', 'Singles'], ['Weekly 0', 'Pre-event'], ['Weekly 2', null], ['Weekly 3', null]]);
  });
});

describe('seasons', () => {
  it('splits the year in half', () => {
    expect(seasonOf(Date.UTC(2026, 5, 30, 23) / 1000)).toBe('2026 H1');
    expect(seasonOf(Date.UTC(2026, 6, 1) / 1000)).toBe('2026 H2');
    expect(seasonEnd('2026 H1')).toBe(Date.UTC(2026, 6, 1) / 1000);
    expect(seasonEnd('2026 H2')).toBe(Date.UTC(2027, 0, 1) / 1000);
  });

  it('ranks a finished half-year by the rating at its end, needing three events in it', () => {
    const crowd = Array.from({ length: 60 }, (_, i) => `p${i}`);
    const events = Array.from({ length: 10 }, (_, e) => ({
      id: `e${e}`, start: Date.UTC(2025, 1 + e, 3) / 1000,
      sets: crowd.slice(0, -1).map((p, i) => [p, crowd[i + 1]!] as [string, string]).concat(e < 2 ? [['p0', 'brief']] : []),
    }));
    const base = input(1);
    const info = new Map(events.map((e) => [e.id, { ...base.info.get('e0')!, details: [] }]));
    const { seasons } = buildSite({ ...base, events, info, players: new Map([...crowd, 'brief'].map((p) => [p, { tag: p, country: null, state: null }])) });
    expect(seasons.map((s) => s.season)).toEqual(['2025 H1']); // the second half isn't over in this data
    expect(seasons[0]!.players).toHaveLength(60);
    expect(seasons[0]!.players[0]![0]).toBe('p0');
    expect(seasons[0]!.players[0]!.slice(2)).toEqual([7, 0]);
  });
});

describe('topCharacters', () => {
  it('orders by games and stops at three', () => {
    expect(topCharacters(new Map([['Roy', 30], ['Ganondorf', 80], ['Kazuya', 20], ['Fox', 15]]))).toEqual(['Ganondorf', 'Roy', 'Kazuya']);
  });
  it('ignores one-off picks, but always keeps a main', () => {
    expect(topCharacters(new Map([['Fox', 200], ['Kirby', 6]]))).toEqual(['Fox']);
    expect(topCharacters(new Map([['Fox', 1]]))).toEqual(['Fox']);
    expect(topCharacters(new Map())).toEqual([]);
  });
});
