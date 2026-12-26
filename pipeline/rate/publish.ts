import fs from 'node:fs';
import path from 'node:path';
import type { GameId, GameInfo, SiteIndex } from '../../src/shared.ts';
import { PUBLIC_DATA_DIR, ROOT, type GameConfig } from '../config.ts';
import { ALL_EVENTS } from '../fetch/archive.ts';
import { countryName, regionOf } from '../lib/countries.ts';
import { log } from '../lib/log.ts';
import { Store } from '../store.ts';
import { buildSite, topCharacters, type EventInfo, type PlayerInfo, type AddedByHand } from './build.ts';
import { predictionQuality } from './engine.ts';
import { loadEvents } from './load.ts';
import { ACTIVE_DAYS, RATING_SETTINGS } from './settings.ts';

const isoDate = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);
const RECENT = 730 * 86_400;

function loadInfo(store: Store): Map<string, EventInfo> {
  const info = new Map<string, EventInfo>();
  type Row = { id: string; tournament: string; name: string; url: string | null; country: string | null; state: string | null; city: string | null; entrants: number };
  for (const r of store.db.prepare('SELECT * FROM events').iterate() as Iterable<unknown>) {
    const e = r as Row;
    const place = [e.city, e.state ?? (e.country && e.country !== 'US' ? countryName(e.country) : null)].filter(Boolean).join(', ');
    info.set(e.id, {
      tournament: e.tournament, name: e.name, place, entrants: e.entrants,
      path: e.url?.replace('https://www.start.gg/tournament/', '') ?? null, entries: new Map(), details: [],
    });
  }
  for (const r of store.db.prepare('SELECT event, player, place, seed FROM entries').iterate() as Iterable<unknown>) {
    const e = r as { event: string; player: string; place: number | null; seed: number | null };
    info.get(e.event)?.entries.set(e.player, { place: e.place, seed: e.seed });
  }
  for (const r of store.db.prepare('SELECT event, winner_score w, loser_score l, round FROM sets ORDER BY event, seq').iterate() as Iterable<unknown>) {
    const s = r as { event: string; w: number | null; l: number | null; round: string | null };
    const reported = s.w !== null && s.l !== null && s.w > s.l;
    info.get(s.event)?.details.push({ score: reported ? `${s.w}-${s.l}` : null, round: s.round });
  }
  return info;
}

/** Characters from the last two years count first, so a player who switched shows who they play now. */
function loadCharacters(store: Store, through: number): Map<string, string[]> {
  const recent = new Map<string, Map<string, number>>();
  const all = new Map<string, Map<string, number>>();
  const add = (to: typeof all, player: string, character: string, games: number) => {
    const m = to.get(player) ?? new Map<string, number>();
    m.set(character, (m.get(character) ?? 0) + games);
    to.set(player, m);
  };
  const rows = store.db.prepare('SELECT c.event, c.player, c.character, c.games, e.start FROM character_games c LEFT JOIN events e ON e.id = c.event');
  for (const r of rows.iterate() as Iterable<unknown>) {
    const c = r as { event: string; player: string; character: string; games: number; start: number | null };
    add(all, c.player, c.character, c.games);
    if (c.event !== ALL_EVENTS && c.start && c.start >= through - RECENT) add(recent, c.player, c.character, c.games);
  }
  return new Map([...all].map(([id, games]) => [id, topCharacters(recent.get(id) ?? games)]));
}

export async function rateAndPublish(game: GameConfig): Promise<void> {
  const store = new Store(game.id);
  log(`${game.short}: calculating ratings`);
  const events = loadEvents(store);
  if (!events.length) throw new Error(`No ${game.name} results stored yet. Run "npm run fetch" first.`);
  const players = new Map<string, PlayerInfo>();
  for (const p of store.db.prepare('SELECT id, tag, country, state FROM players').all() as unknown as ({ id: string } & PlayerInfo)[])
    players.set(p.id, { tag: p.tag, country: p.country, state: p.state });
  const { entries: addedByHand } = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'added-by-hand.json'), 'utf8')) as { entries: AddedByHand[] };
  const built = buildSite({
    game: game.id, events, info: loadInfo(store), players, characters: loadCharacters(store, events.at(-1)!.start), addedByHand,
  });
  const quality = predictionQuality(events, RATING_SETTINGS, events[Math.floor(events.length * 0.6)]!.start);
  const newest = new Map<string, number>();
  for (const e of store.db.prepare('SELECT country, max(start) start FROM events WHERE country IS NOT NULL GROUP BY country').all() as { country: string; start: number }[]) {
    const region = regionOf(e.country);
    if (region) newest.set(region, Math.max(newest.get(region) ?? 0, e.start));
  }
  const refreshedAt = store.getMeta('fetchedAt') ?? new Date().toISOString();
  store.close();

  // Written next to the live folder and swapped in, so the site never sees half a refresh.
  const target = path.join(PUBLIC_DATA_DIR, game.id);
  const next = `${target}.next`;
  fs.rmSync(next, { recursive: true, force: true });
  fs.mkdirSync(path.join(next, 'players'), { recursive: true });
  fs.mkdirSync(path.join(next, 'seasons'), { recursive: true });
  let bytes = 0;
  const write = (name: string, value: unknown) => {
    const text = JSON.stringify(value);
    bytes += text.length;
    fs.writeFileSync(path.join(next, name), text);
  };
  write('rankings.json', built.rankings);
  write('events.json', built.events);
  built.shards.forEach((s, i) => write(`players/${i}.json`, s));
  for (const s of built.seasons) write(`seasons/${s.season.replace(' ', '-')}.json`, s);
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(next, target);

  const indexFile = path.join(PUBLIC_DATA_DIR, 'index.json');
  const index: SiteIndex = fs.existsSync(indexFile) ? (JSON.parse(fs.readFileSync(indexFile, 'utf8')) as SiteIndex) : { games: {} as Record<GameId, GameInfo> };
  const computed = built.rankings.players.filter((p) => !(p[0] in built.rankings.addedByHand));
  index.games[game.id] = {
    id: game.id, name: game.name, short: game.short, minEntrants: game.minEntrants,
    through: isoDate(built.through), activeSince: isoDate(built.through - ACTIVE_DAYS * 86_400), refreshedAt,
    events: events.length, sets: built.sets, ranked: computed.length, active: computed.filter((p) => p[10]).length,
    accuracy: Math.round(quality.accuracy * 1000) / 1000, seasons: built.seasons.map((s) => s.season),
    regions: [...newest].sort((a, b) => b[1] - a[1]).map(([region, start]) => [region, isoDate(start)]),
  };
  fs.writeFileSync(indexFile, JSON.stringify(index, null, 2));
  log(`  ${events.length.toLocaleString('en')} events, ${built.sets.toLocaleString('en')} sets, ${computed.length.toLocaleString('en')} players ranked, ${(bytes / 1e6).toFixed(0)} MB written`);
}
