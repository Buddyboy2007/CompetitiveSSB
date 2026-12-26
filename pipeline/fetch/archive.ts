import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';
import type { ReadableStream } from 'node:stream/web';
import { CACHE_DIR, type GameConfig } from '../config.ts';
import { toCountryCode, toStateCode } from '../lib/countries.ts';
import { isRankedSingles } from '../lib/events.ts';
import { log } from '../lib/log.ts';
import type { SetRow, Store } from '../store.ts';

/** Melee results from github.com/smashdata/ThePlayerDatabase, the open database behind smashdata.gg. */

const LATEST = 'https://api.github.com/repos/smashdata/ThePlayerDatabase/releases/latest';
const ASSET = 'melee_player_database.zip';
export const SOURCE = 'smashdata';
/** Character totals in the archive are per player, not per event. They are stored under this event id. */
export const ALL_EVENTS = '*';

export interface ArchiveSet {
  winner_id: string | null;
  p1_id: string | null;
  p2_id: string | null;
  p1_score: number | null;
  p2_score: number | null;
  location_names: string | null;
  bracket_order: string | null;
  set_order: string | null;
}

/** A, B, … Z, AA, AB, …: start.gg's set letters follow the order the sets are played in. */
const letterOrder = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

/** Drops disqualifications and the archive's repeated rows, and puts sets in playing order. */
export function cleanSets(rows: ArchiveSet[]): SetRow[] {
  const seen = new Set<string>();
  return rows
    .filter((r) => {
      if (!r.p1_id || !r.p2_id || !r.winner_id || r.p1_id === r.p2_id) return false;
      if (r.winner_id !== r.p1_id && r.winner_id !== r.p2_id) return false;
      if ((r.p1_score ?? 0) < 0 || (r.p2_score ?? 0) < 0) return false;
      const key = [r.bracket_order, r.set_order, r.location_names, ...[r.p1_id, r.p2_id].sort()].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        Number(a.bracket_order || 0) - Number(b.bracket_order || 0) || letterOrder(a.set_order ?? '', b.set_order ?? ''),
    )
    .map((r) => {
      const firstWon = r.winner_id === r.p1_id;
      const reported = (r.p1_score ?? 0) + (r.p2_score ?? 0) > 0;
      const names = JSON.parse(r.location_names || '[]') as string[];
      return {
        winner: r.winner_id!,
        loser: firstWon ? r.p2_id! : r.p1_id!,
        winnerScore: reported ? (firstWon ? r.p1_score : r.p2_score) : null,
        loserScore: reported ? (firstWon ? r.p2_score : r.p1_score) : null,
        round: names.at(-1) ?? null,
      };
    });
}

const CHARACTER_NAMES: Record<string, string> = {
  bowser: 'Bowser', captainfalcon: 'Captain Falcon', donkeykong: 'Donkey Kong', drmario: 'Dr. Mario', falco: 'Falco', fox: 'Fox',
  ganondorf: 'Ganondorf', iceclimbers: 'Ice Climbers', jigglypuff: 'Jigglypuff', kirby: 'Kirby', link: 'Link', luigi: 'Luigi',
  mario: 'Mario', marth: 'Marth', mewtwo: 'Mewtwo', mrgameandwatch: 'Mr. Game & Watch', ness: 'Ness', peach: 'Peach', pichu: 'Pichu',
  pikachu: 'Pikachu', roy: 'Roy', samus: 'Samus', sheik: 'Sheik', yoshi: 'Yoshi', younglink: 'Young Link', zelda: 'Zelda',
};

export function meleeCharacter(slug: string): string | null {
  return CHARACTER_NAMES[slug.replace(/^melee\//, '').replace(/[^a-z]/g, '')] ?? null;
}

export function titleFromSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

const parse = <T>(json: string | null, fallback: T): T => {
  try {
    return json ? ((JSON.parse(json) as T) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
};

async function download(): Promise<{ file: string; release: string }> {
  const dir = path.join(CACHE_DIR, 'smashdata');
  const file = path.join(dir, 'melee_player_database', 'melee_player_database.db');
  const marker = path.join(dir, 'release.txt');
  const have = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : null;
  const response = await fetch(LATEST, { headers: { 'User-Agent': 'smash-rankings' } }).catch(() => null);
  if (!response?.ok) {
    if (have && fs.existsSync(file)) {
      log('  could not check for a newer archive, using the downloaded one');
      return { file, release: have };
    }
    throw new Error('Could not reach GitHub to find the Melee archive.');
  }
  const release = (await response.json()) as { tag_name: string; assets: { name: string; browser_download_url: string; size: number }[] };
  if (have === release.tag_name && fs.existsSync(file)) return { file, release: have };
  const asset = release.assets.find((a) => a.name === ASSET);
  if (!asset) throw new Error(`The latest archive release (${release.tag_name}) has no ${ASSET}.`);
  const zip = path.join(dir, ASSET);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(zip) || fs.statSync(zip).size !== asset.size) {
    log(`  downloading ${ASSET} (${Math.round(asset.size / 1e6)} MB)`);
    const body = await fetch(asset.browser_download_url);
    if (!body.ok || !body.body) throw new Error(`Downloading the Melee archive failed (${body.status}).`);
    await pipeline(Readable.fromWeb(body.body as ReadableStream), fs.createWriteStream(zip));
  }
  if (!fs.existsSync(file) || fs.statSync(file).mtimeMs < fs.statSync(zip).mtimeMs) {
    const unzip = spawnSync('unzip', ['-o', '-q', zip, '-d', dir], { stdio: 'inherit' });
    if (unzip.status !== 0) throw new Error('Unpacking the Melee archive failed. Is `unzip` installed?');
  }
  fs.writeFileSync(marker, release.tag_name);
  return { file, release: release.tag_name };
}

export async function fetchArchive(game: GameConfig, store: Store): Promise<void> {
  log(`${game.short}: checking the smashdata.gg archive`);
  const { file, release } = await download();
  const revision = `${release}/${game.minEntrants}/v1`;
  if (store.getMeta('archiveRevision') === revision) {
    log(`  already imported (${release})`);
    return;
  }
  const db = new DatabaseSync(file, { readOnly: true });
  type Tournament = {
    key: string; cleaned_name: string | null; tournament_name: string; tournament_event: string | null; start: number;
    country: string | null; state: string | null; city: string | null; entrants: number; placings: string | null;
  };
  const tournaments = (
    db.prepare('SELECT * FROM tournament_info WHERE online = 0 AND entrants >= ? AND start > 0').all(game.minEntrants) as Tournament[]
  ).filter((t) => isRankedSingles(titleFromSlug(t.tournament_event ?? '')));
  const keys = new Set(tournaments.map((t) => t.key));
  log(`  importing ${tournaments.length} events`);

  const seeds = new Map<string, number>();
  const characters: { player: string; character: string; games: number }[] = [];
  type Player = { player_id: string; tag: string | null; prefixes: string | null; country: string | null; state: string | null; placings: string | null; characters: string | null };
  const players: Player[] = [];
  for (const row of db.prepare('SELECT player_id, tag, prefixes, country, state, placings, characters FROM players').iterate()) {
    const p = row as unknown as Player;
    let ranked = false;
    for (const x of parse<{ key: string; seed: number | null }[]>(p.placings, []))
      if (keys.has(x.key)) {
        ranked = true;
        if (x.seed && x.seed > 0) seeds.set(`${x.key}|${p.player_id}`, x.seed);
      }
    if (!ranked || !p.tag) continue;
    players.push(p);
    for (const [slug, games] of Object.entries(parse<Record<string, number> | ''>(p.characters, '') || {})) {
      const character = meleeCharacter(slug);
      if (character) characters.push({ player: p.player_id, character, games });
    }
  }

  const setsOf = db.prepare('SELECT * FROM sets WHERE tournament_key = ?');
  store.transaction(() => {
    for (const id of store.revisions(SOURCE).keys()) store.removeEvent(id);
    store.db.prepare('DELETE FROM character_games WHERE event = ?').run(ALL_EVENTS);
    for (const t of tournaments) {
      const country = toCountryCode(t.country);
      const id = t.tournament_event ? `${t.tournament_name}/${t.tournament_event}` : t.key;
      store.putEvent({
        id,
        tournament: t.cleaned_name || titleFromSlug(t.tournament_name),
        name: titleFromSlug(t.tournament_event || 'melee-singles'),
        url: t.tournament_event ? `https://www.start.gg/tournament/${t.tournament_name}/event/${t.tournament_event}` : null,
        start: t.start,
        country,
        state: toStateCode(t.state, country),
        city: t.city,
        entrants: t.entrants,
        source: SOURCE,
        revision: release,
        sets: cleanSets(setsOf.all(t.key) as unknown as ArchiveSet[]),
        entries: parse<[string | number, number][]>(t.placings, []).map(([player, place]) => ({
          player: String(player),
          place,
          seed: seeds.get(`${t.key}|${player}`) ?? null,
        })),
        characters: [],
      });
    }
    const insert = store.db.prepare('INSERT OR REPLACE INTO character_games (event, player, character, games) VALUES (?,?,?,?)');
    for (const c of characters) insert.run(ALL_EVENTS, c.player, c.character, c.games);
    for (const p of players) {
      const country = toCountryCode(p.country);
      store.putPlayer({
        id: p.player_id,
        tag: p.tag!,
        prefix: parse<string[]>(p.prefixes, []).at(-1) || null,
        country,
        state: toStateCode(p.state, country),
      });
    }
  });
  db.close();
  const last = Math.max(...tournaments.map((t) => t.start));
  store.setMeta('archiveThrough', String(last));
  store.setMeta('archiveRevision', revision);
  store.setMeta('fetchedAt', new Date().toISOString());
}
