import { describe, expect, it, vi } from 'vitest';
import { cleanSets, meleeCharacter, type ArchiveSet } from '../../pipeline/fetch/archive.ts';
import { countsTowardsRatings, mergeResolver, parseTree, stateFromAddress, toEventRecord, type Attr, type Match } from '../../pipeline/fetch/mirror.ts';
import { StartggClient, toSets, type ApiSet } from '../../pipeline/fetch/startgg.ts';
import { regionOf, toCountryCode } from '../../pipeline/lib/countries.ts';
import { isRankedSingles } from '../../pipeline/lib/events.ts';
import { batches, runPool } from '../../pipeline/lib/git.ts';
import { Store } from '../../pipeline/store.ts';

const attr: Attr = {
  event_id: 7, tournament_name: 'Big House', event_name: 'Ultimate Singles', num_entrants: 128, offline: true, timestamp: 1_700_000_000,
  url: '/tournament/big-house/event/ultimate-singles', place: { country_code: 'US', city: 'Detroit', venue_address: '1 Main St, Detroit, MI 48226, USA' },
};
const match = (over: Partial<Match>): Match => ({
  match_id: 1, winner_id: 10, loser_id: 20, winner_score: 3, loser_score: 1, round_text: 'Grand Final', phase_order: 1, completed_at: 5, ...over,
});

describe('isRankedSingles', () => {
  it.each(['Ultimate Singles', 'Melee Singles 6:00 PM', 'Singles (64-player bracket)', 'スマブラSP シングル', 'SSBU 1v1', 'Torneo Individual'])('counts %s', (name) =>
    expect(isRankedSingles(name)).toBe(true));
  it.each(['Ultimate Doubles', 'SSBU 2v2', 'Squad Strike', 'Amateur Bracket', 'Low Tier Singles', 'Crew Battle', 'Dobles', 'Arcadian', 'Singles Rookies', 'Singles - Amatuer Bracket', 'Middle School Bracket', 'Ladders', 'B-Class', 'チーム戦'])('leaves out %s', (name) =>
    expect(isRankedSingles(name)).toBe(false));
});

describe('Ultimate mirror', () => {
  it('counts offline events that are big enough', () => {
    expect(countsTowardsRatings(attr, 64)).toBe(true);
    expect(countsTowardsRatings({ ...attr, offline: false }, 64)).toBe(false);
    expect(countsTowardsRatings({ ...attr, offline: null }, 64)).toBe(false);
    expect(countsTowardsRatings({ ...attr, num_entrants: 63 }, 64)).toBe(false);
    expect(countsTowardsRatings({ ...attr, num_entrants: null }, 64)).toBe(false);
  });

  it('drops disqualifications, cancelled sets and unknown players, and sorts by when sets were played', () => {
    const record = toEventRecord(attr, [
      match({ match_id: 3, completed_at: 9, winner_id: 20, loser_id: 30 }),
      match({ match_id: 2, completed_at: 1 }),
      match({ match_id: 4, dq: true }), match({ match_id: 5, cancel: true }), match({ match_id: 6, loser_id: null }), match({ match_id: 7, loser_score: -1 }),
    ], [{ placement: 1, user_id: 10 }, { placement: 2, user_id: null }], [{ seed_num: 4, user_id: 10 }], 'r');
    expect(record.sets.map((s) => [s.winner, s.loser])).toEqual([['10', '20'], ['20', '30']]);
    expect(record.entries).toEqual([{ player: '10', place: 1, seed: 4 }]);
    expect(record).toMatchObject({ country: 'US', state: 'MI', city: 'Detroit', url: 'https://www.start.gg/tournament/big-house/event/ultimate-singles' });
  });

  it('counts characters per game but not random picks', () => {
    const selections = [{ user_id: 10, character_name: 'Roy' }, { user_id: 20, character_name: 'Random Character' }];
    expect(toEventRecord(attr, [match({ details: [{ selections }, { selections }] })], [], [], 'r').characters).toEqual([{ player: '10', character: 'Roy', games: 2 }]);
  });

  it('follows merged accounts, and drops a set that then has one player on both sides', () => {
    const canonical = mergeResolver([{ old: 1, new: 2 }, { old: 2, new: 3 }]);
    expect(canonical(1)).toBe('3');
    expect(mergeResolver([{ old: 1, new: 2 }, { old: 2, new: 1 }])(1)).toMatch(/^[12]$/);
    expect(toEventRecord(attr, [match({ winner_id: 1, loser_id: 3 })], [], [], 'r', canonical).sets).toEqual([]);
  });

  it('reads states only from US addresses', () => {
    expect(stateFromAddress('1 Main St, Detroit, MI 48226, USA', 'US')).toBe('MI');
    expect(stateFromAddress('Av. Providencia 1, Santiago, Chile', 'CL')).toBeNull();
    expect(stateFromAddress(null, 'US')).toBeNull();
  });

  it('groups the file listing by event and skips copies of lower brackets', () => {
    const line = (oid: string, file: string) => `100644 blob ${oid}\tdata/startgg/Japan/${file}`;
    const tree = parseTree([line('a', 'events/2025/篝火/1/attr.json'), line('b', 'events/2025/篝火/1/matches.json'), line('c', 'events/2025/x/class_phases/2/attr.json'), line('d', 'users/3.jsonl'), line('e', 'manual/user_merges.json')].join('\0') + '\0');
    expect(tree).toEqual({ events: [{ attr: 'a', matches: 'b' }], users: ['d'], merges: 'e' });
  });
});

describe('Melee archive', () => {
  const row = (over: Partial<ArchiveSet>): ArchiveSet => ({ winner_id: '1', p1_id: '1', p2_id: '2', p1_score: 3, p2_score: 0, location_names: '["GF","Grand Final"]', bracket_order: '1', set_order: 'A', ...over });

  it('removes repeats and disqualifications, and orders the letters as start.gg does', () => {
    const sets = cleanSets([row({ set_order: 'AA', p2_id: '9' }), row({ set_order: 'Z', p2_id: '8' }), row({}), row({}), row({ set_order: 'C', p2_score: -1 }), row({ set_order: 'D', winner_id: '5' })]);
    expect(sets.map((s) => s.loser)).toEqual(['2', '8', '9']);
    expect(sets[0]).toMatchObject({ winnerScore: 3, loserScore: 0, round: 'Grand Final' });
  });

  it('puts the winner first and keeps unreported scores empty', () => {
    expect(cleanSets([row({ winner_id: '2', p1_score: 0, p2_score: 0 })])[0]).toMatchObject({ winner: '2', loser: '1', winnerScore: null, loserScore: null });
  });

  it('names characters', () => {
    expect(meleeCharacter('melee/captainfalcon')).toBe('Captain Falcon');
    expect(meleeCharacter('melee/random')).toBeNull();
  });
});

describe('start.gg client', () => {
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const client = (...replies: Response[]) => {
    const fetch = vi.fn(async () => replies.shift()!);
    return { fetch, api: new StartggClient({ token: 'test-token', fetch: fetch as unknown as typeof globalThis.fetch, sleep: async () => {}, spacing: 0 }) };
  };

  it('waits and tries again when told to slow down', async () => {
    const { api, fetch } = client(reply(429, { message: 'Rate limit exceeded' }), reply(200, { data: { ok: 1 } }));
    expect(await api.query('q', {})).toEqual({ ok: 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('explains a refused token without showing it', async () => {
    const error = await client(reply(401, { message: 'Invalid token' })).api.query('q', {}).catch((e: Error) => e);
    expect(String(error)).toMatch(/STARTGG_TOKEN/);
    expect(String(error)).not.toContain('test-token');
  });

  it('asks for smaller pages when a request is too complex', async () => {
    const page = { data: { list: { pageInfo: { totalPages: 1 }, nodes: [1, 2] } } };
    const { api, fetch } = client(reply(200, { errors: [{ message: 'Your query complexity is too high' }] }), reply(200, page));
    expect(await api.pages('q', {}, 40, (d) => d.list)).toEqual([1, 2]);
    const sizes = (fetch.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)).variables.perPage);
    expect(sizes).toEqual([40, 20]);
  });

  it('turns API sets into results', () => {
    const slot = (id: number, value: number) => ({ entrant: { id }, standing: { stats: { score: { value } } } });
    const set = (over: Partial<ApiSet>): ApiSet => ({ id: 1, completedAt: 1, winnerId: 5, fullRoundText: 'Winners Final', slots: [slot(4, 1), slot(5, 3)], games: null, ...over });
    const { sets } = toSets([set({}), set({ slots: [slot(4, -1), slot(5, 0)] }), set({ slots: null })], new Map([[4, 'four'], [5, 'five']]));
    expect(sets).toEqual([{ winner: 'five', loser: 'four', winnerScore: 3, loserScore: 1, round: 'Winners Final' }]);
  });
});

describe('downloads', () => {
  it('splits work into batches', () => expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]));

  it('repeats a failed batch, and gives up after the last attempt', async () => {
    let failures = 2;
    const done: number[] = [];
    await runPool([1, 2, 3], 2, 3, async (n) => {
      if (n === 2 && failures-- > 0) throw new Error('stalled');
      done.push(n);
    });
    expect(done.sort()).toEqual([1, 2, 3]);
    await expect(runPool([1], 1, 2, async () => { throw new Error('stalled'); })).rejects.toThrow('stalled');
  });
});

describe('store', () => {
  it('replaces an event instead of doubling it', () => {
    const store = new Store('ultimate', ':memory:');
    const record = toEventRecord(attr, [match({}), match({ match_id: 2 })], [], [], 'r1');
    store.putEvent(record);
    store.putEvent({ ...record, revision: 'r2', sets: record.sets.slice(0, 1) });
    expect(store.db.prepare('SELECT count(*) n FROM sets').get()).toEqual({ n: 1 });
    expect(store.revisions('smash_database').get('7')).toBe('r2');
    store.removeEvent('7');
    expect(store.db.prepare('SELECT count(*) n FROM sets').get()).toEqual({ n: 0 });
    store.close();
  });
});

describe('countries', () => {
  it('reads names and codes', () => {
    expect(toCountryCode('Chile')).toBe('CL');
    expect(toCountryCode('CL')).toBe('CL');
    expect(toCountryCode('')).toBeNull();
    expect(regionOf('CL')).toBe('South America');
    expect(regionOf('JP')).toBe('Asia');
  });
});
