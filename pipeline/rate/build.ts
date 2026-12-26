import type { EventRow, GameId, HandEntry, PlayerDetail, PlayerRow, RankingsFile, SeasonFile, SetTournament, ShardFile } from '../../src/shared.ts';
import { SHARDS, shardOf } from '../../src/shared.ts';
import { rateEvents, type RatedEvent } from './engine.ts';
import { afterBreak } from './glicko2.ts';
import { ACTIVE_DAYS, CHANGE_DAYS, MAX_RD, MIN_EVENTS, RATING_SETTINGS, SEASON_MIN_EVENTS, SEASON_SIZE, SETTLED_RD } from './settings.ts';

const DAY = 86_400;

export interface EventInfo {
  tournament: string;
  name: string;
  place: string;
  entrants: number;
  path: string | null;
  /** Player id → placing and seed */
  entries: Map<string, { place: number | null; seed: number | null }>;
  /** Score and round for each set, in the same order as the rated sets */
  details: { score: string | null; round: string | null }[];
}

export interface PlayerInfo {
  tag: string;
  country: string | null;
  state: string | null;
}

export interface AddedByHand {
  game: string;
  id: string;
  tag: string;
  country: string | null;
  state?: string | null;
  characters: string[];
  wins?: number;
  losses?: number;
  rating?: number;
  /** Instead of `rating`, when only an upper limit is known */
  ratingUnder?: number;
  /** Instead of `rating`, when only a lower limit is known */
  ratingOver?: number;
  active: boolean;
  note?: string;
  /** Made-up rating history, oldest first. Kept apart from the real tournaments. */
  tournaments?: { name: string; date: string; entrants: number; place: number; rating: number }[];
}

function historyOf({ tag, tournaments = [] }: AddedByHand, rating: number, limit: HandEntry['limit']): SetTournament[] {
  const rows = tournaments.map((t): SetTournament => [t.name, Date.parse(t.date) / 1000, t.entrants, t.place, t.rating]);
  if (rows.some((r, i) => !Number.isFinite(r[1]) || (i > 0 && r[1] <= rows[i - 1]![1]))) throw new Error(`added-by-hand.json: ${tag}'s tournaments need dates, oldest first`);
  const last = rows.at(-1)?.[4] ?? rating;
  if (limit === 'under' ? last > rating : limit === 'over' ? last < rating : last !== rating) throw new Error(`added-by-hand.json: ${tag}'s last tournament has to match the rating`);
  return rows;
}

export interface BuildInput {
  game: GameId;
  events: RatedEvent[];
  info: Map<string, EventInfo>;
  players: Map<string, PlayerInfo>;
  /** Player id → characters, most played first */
  characters: Map<string, string[]>;
  addedByHand: AddedByHand[];
  /** Largest rating deviation a listed player may have */
  maxRd?: number;
}

export interface BuildOutput {
  through: number;
  rankings: RankingsFile;
  seasons: SeasonFile[];
  events: EventRow[];
  shards: ShardFile[];
  sets: number;
}

/** "2026 H1" is January to June, "2026 H2" is July to December. */
export function seasonOf(seconds: number): string {
  const date = new Date(seconds * 1000);
  return `${date.getUTCFullYear()} H${date.getUTCMonth() < 6 ? 1 : 2}`;
}

export function seasonEnd(season: string): number {
  const [year, half] = season.split(' H').map(Number) as [number, number];
  return Date.UTC(half === 1 ? year : year + 1, half === 1 ? 6 : 0, 1) / 1000;
}

/** Main, secondary and tertiary. The extra two need a real share of the games, so one-off picks don't count. */
export function topCharacters(games: Map<string, number>): string[] {
  const sorted = [...games].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const total = sorted.reduce((sum, [, n]) => sum + n, 0);
  return sorted.filter(([, n], i) => i === 0 || (n >= 5 && n / total >= 0.08)).slice(0, 3).map(([name]) => name);
}

export function buildSite(input: BuildInput): BuildOutput {
  const { events, info, players, maxRd = MAX_RD } = input;
  const settledRd = Math.max(SETTLED_RD, maxRd);
  const settled = (r: { rating: number; rd: number }) => (r.rd <= settledRd ? Math.round(r.rating) : null);
  const through = events.at(-1)?.start ?? 0;
  const eventIndex = new Map(events.map((e, i) => [e.id, i]));
  const details = new Map<string, PlayerDetail>();
  const detailOf = (id: string) => {
    let d = details.get(id);
    if (!d) details.set(id, (d = { events: [], sets: [] }));
    return d;
  };

  // Season standings are taken from everyone's rating at the last event before the season ended.
  const seasons: SeasonFile[] = [];
  const running = new Map<string, number | null>();
  let season = events.length ? seasonOf(events[0]!.start) : '';
  let played = new Map<string, { events: number; wins: number; losses: number }>();
  const closeSeason = () => {
    const eligible = [...played]
      .filter(([id, p]) => p.events >= SEASON_MIN_EVENTS && running.get(id) !== null)
      .map(([id, p]) => [id, running.get(id)!, p.wins, p.losses] as SeasonFile['players'][number])
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    // A handful of events isn't a season worth ranking (2020 and the archive's early years).
    if (eligible.length >= 50) seasons.push({ season, players: eligible });
    played = new Map();
  };

  let sets = 0;
  const ratings = rateEvents(events, RATING_SETTINGS, ({ event, changes }) => {
    const index = eventIndex.get(event.id)!;
    const meta = info.get(event.id)!;
    if (seasonOf(event.start) !== season) {
      closeSeason();
      season = seasonOf(event.start);
    }
    sets += event.sets.length;
    const tally = new Map<string, { wins: number; losses: number }>();
    for (const id of changes.keys()) tally.set(id, { wins: 0, losses: 0 });
    event.sets.forEach(([winner, loser], i) => {
      tally.get(winner)!.wins++;
      tally.get(loser)!.losses++;
      const { score, round } = meta.details[i] ?? { score: null, round: null };
      detailOf(winner).sets.push([index, loser, settled(changes.get(loser)!.before), 1, score, round]);
      detailOf(loser).sets.push([index, winner, settled(changes.get(winner)!.before), 0, score, round]);
    });
    for (const [id, { before, after }] of changes) {
      const { wins, losses } = tally.get(id)!;
      const entry = meta.entries.get(id);
      const rating = settled(after);
      const arrivedWith = settled(before);
      const change = rating === null || arrivedWith === null ? null : rating - arrivedWith;
      detailOf(id).events.push([index, entry?.place ?? null, entry?.seed ?? null, rating, change, wins, losses]);
      running.set(id, rating);
      const p = played.get(id) ?? { events: 0, wins: 0, losses: 0 };
      played.set(id, { events: p.events + 1, wins: p.wins + wins, losses: p.losses + losses });
    }
  });
  if (season && seasonEnd(season) <= through) closeSeason();

  const characterNames: string[] = [];
  const characterIndex = new Map<string, number>();
  const indexOf = (name: string) => {
    if (!characterIndex.has(name)) characterIndex.set(name, characterNames.push(name) - 1);
    return characterIndex.get(name)!;
  };

  const rows: PlayerRow[] = [];
  for (const [id, r] of ratings) {
    const detail = details.get(id)!;
    const now = afterBreak(r, through - r.lastPlayed, RATING_SETTINGS);
    const player = players.get(id);
    if (!player || detail.events.length < MIN_EVENTS || r.rd > maxRd) continue;
    const cutoff = through - CHANGE_DAYS * DAY;
    const earlier = detail.events.findLast((e) => events[e[0]]!.start <= cutoff);
    const rating = Math.round(r.rating);
    rows.push([
      id, player.tag, player.country, player.state,
      (input.characters.get(id) ?? []).map(indexOf),
      detail.events.reduce((n, e) => n + e[5]!, 0),
      detail.events.reduce((n, e) => n + e[6]!, 0),
      rating,
      Math.round(1.96 * now.rd),
      typeof earlier?.[3] === 'number' ? rating - earlier[3] : null,
      r.lastPlayed >= through - ACTIVE_DAYS * DAY ? 1 : 0,
      detail.events.length,
    ]);
  }
  const addedByHand: RankingsFile['addedByHand'] = {};
  for (const s of input.addedByHand.filter((x) => x.game === input.game)) {
    const rating = s.rating ?? s.ratingUnder ?? s.ratingOver;
    if (rating === undefined) throw new Error(`added-by-hand.json: ${s.tag} needs a rating, ratingUnder or ratingOver`);
    rows.push([s.id, s.tag, s.country, s.state ?? null, s.characters.slice(0, 3).map(indexOf), s.wins ?? null, s.losses ?? null, rating, null, null, s.active ? 1 : 0, s.tournaments?.length || null]);
    const limit = s.rating !== undefined ? null : s.ratingUnder !== undefined ? 'under' : 'over';
    addedByHand[s.id] = { note: s.note ?? null, limit, tournaments: historyOf(s, rating, limit) };
  }
  // At the same number, "3000+" goes above 3000 and "<1000" below 1000.
  const nudge = (row: PlayerRow) => ({ over: 1, under: -1, none: 0 })[addedByHand[row[0]]?.limit ?? 'none'];
  rows.sort((a, b) => b[7] - a[7] || nudge(b) - nudge(a) || (a[0] < b[0] ? -1 : 1));

  const listed = new Set(rows.map((r) => r[0]));
  const shards: ShardFile[] = Array.from({ length: SHARDS }, () => ({ players: {}, tags: {} }));
  for (const row of rows) {
    const detail = details.get(row[0]);
    if (!detail) continue;
    const shard = shards[shardOf(row[0])]!;
    shard.players[row[0]] = { events: detail.events.toReversed(), sets: detail.sets.toReversed() };
    for (const s of detail.sets) if (!listed.has(s[1])) shard.tags[s[1]] = players.get(s[1])?.tag ?? 'Unknown player';
  }

  const brackets = new Map<string, number>();
  const tournamentOf = (e: RatedEvent) => info.get(e.id)!.path?.split('/')[0] ?? `${info.get(e.id)!.tournament} ${e.start}`;
  for (const e of events) brackets.set(tournamentOf(e), (brackets.get(tournamentOf(e)) ?? 0) + 1);

  return {
    through,
    rankings: { characters: characterNames, players: rows, addedByHand },
    seasons: seasons.toReversed().map((s) => ({ ...s, players: s.players.filter((p) => listed.has(p[0])).slice(0, SEASON_SIZE) })),
    events: events.map((e) => {
      const i = info.get(e.id)!;
      return [i.tournament, brackets.get(tournamentOf(e))! > 1 ? i.name : null, e.start, i.place, i.entrants, i.path];
    }),
    shards,
    sets,
  };
}
