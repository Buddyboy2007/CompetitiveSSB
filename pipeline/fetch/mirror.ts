import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR, type GameConfig } from '../config.ts';
import { toCountryCode, toStateCode } from '../lib/countries.ts';
import { isRankedSingles } from '../lib/events.ts';
import { fetchBlobs, git, readBlobs } from '../lib/git.ts';
import { log } from '../lib/log.ts';
import type { EventRecord, Store } from '../store.ts';

/**
 * Ultimate results from github.com/tosakazu/smash_database, a public mirror of start.gg results with one branch per
 * region. Only the files that are needed are downloaded: every event's small attributes file, then the results of the
 * events that count.
 */

const REPO = 'https://github.com/tosakazu/smash_database.git';
export const SOURCE = 'smash_database';

/** Region folder → branches to use, in order of preference. */
const BRANCHES: Record<string, string[]> = {
  Japan: ['data-Japan'],
  North_America: ['data-North_America-auto', 'data-North_America'],
  Europe: ['data-Europe'],
  South_America: ['data-South_America'],
  Oceania: ['data-Oceania'],
  Korea: ['data-Korea'],
  East_Asia: ['data-East_Asia'],
  Other_Asia: ['data-Other_Asia'],
  Middle_East_Africa: ['data-Middle_East_Africa'],
};

export interface Attr {
  event_id: number;
  tournament_name: string;
  event_name: string;
  place?: { country_code?: string | null; city?: string | null; venue_address?: string | null };
  num_entrants: number | null;
  offline: boolean | null;
  url?: string | null;
  timestamp: number;
}

export interface Match {
  match_id: number;
  winner_id: number | null;
  loser_id: number | null;
  winner_score: number | null;
  loser_score: number | null;
  round_text: string | null;
  phase_order: number | null;
  dq?: boolean;
  cancel?: boolean;
  completed_at: number | null;
  details?: { selections?: { user_id: number | null; character_name: string | null }[] }[];
}

export function countsTowardsRatings(attr: Attr, minEntrants: number): boolean {
  return attr.offline === true && (attr.num_entrants ?? 0) >= minEntrants && isRankedSingles(attr.event_name);
}

/** Two-letter state from a US street address such as "…, Seattle, WA 98101, USA". */
export function stateFromAddress(address: string | null | undefined, country: string | null): string | null {
  const match = address?.match(/,\s*([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?\s*(?:,|$)/);
  return toStateCode(match?.[1], country);
}

export function toEventRecord(
  attr: Attr,
  matches: Match[],
  standings: { placement: number; user_id: number | null }[],
  seeds: { seed_num: number; user_id: number | null }[],
  revision: string,
  canonical: (id: number) => string = String,
): EventRecord {
  const played = matches
    .filter((m) => !m.dq && !m.cancel && m.winner_id && m.loser_id && (m.winner_score ?? 0) >= 0 && (m.loser_score ?? 0) >= 0)
    .sort(
      (a, b) =>
        (a.phase_order ?? 0) - (b.phase_order ?? 0) || (a.completed_at ?? 0) - (b.completed_at ?? 0) || a.match_id - b.match_id,
    );
  const seedOf = new Map(seeds.filter((s) => s.user_id).map((s) => [canonical(s.user_id!), s.seed_num]));
  const characters = new Map<string, number>();
  for (const m of played)
    for (const game of m.details ?? [])
      for (const pick of game.selections ?? []) {
        if (!pick.user_id || !pick.character_name || /^random/i.test(pick.character_name)) continue;
        const key = `${canonical(pick.user_id)}\t${pick.character_name}`;
        characters.set(key, (characters.get(key) ?? 0) + 1);
      }
  const country = toCountryCode(attr.place?.country_code);
  return {
    id: String(attr.event_id),
    tournament: attr.tournament_name,
    name: attr.event_name,
    url: attr.url ? `https://www.start.gg${attr.url}` : null,
    start: attr.timestamp,
    country,
    state: stateFromAddress(attr.place?.venue_address, country),
    city: attr.place?.city ?? null,
    entrants: attr.num_entrants ?? 0,
    source: SOURCE,
    revision,
    sets: played
      .map((m) => ({
        winner: canonical(m.winner_id!),
        loser: canonical(m.loser_id!),
        winnerScore: m.winner_score,
        loserScore: m.loser_score,
        round: m.round_text,
      }))
      .filter((s) => s.winner !== s.loser),
    entries: standings
      .filter((s) => s.user_id)
      .map((s) => ({ player: canonical(s.user_id!), place: s.placement, seed: seedOf.get(canonical(s.user_id!)) ?? null })),
    characters: [...characters].map(([key, games]) => {
      const [player = '', character = ''] = key.split('\t');
      return { player, character, games };
    }),
  };
}

/** Resolves chains of merged start.gg accounts (A→B, B→C) to the account in use now. */
export function mergeResolver(merges: { old: number; new: number }[]): (id: number) => string {
  const next = new Map(merges.map((m) => [m.old, m.new]));
  return (id) => {
    let current = id;
    for (let hops = 0; hops < 20 && next.has(current); hops++) current = next.get(current)!;
    return String(current);
  };
}

type Files = Partial<Record<'attr' | 'matches' | 'standings' | 'seeds', string>>;

/** Groups `git ls-tree -r -z` output into the files of each event, plus the region's index files. */
export function parseTree(listing: string): { events: Files[]; users: string[]; merges: string | null } {
  const events = new Map<string, Files>();
  const users: string[] = [];
  let merges: string | null = null;
  for (const line of listing.split('\0')) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const oid = line.slice(0, tab).split(' ')[2]!;
    const file = line.slice(tab + 1);
    const event = file.match(/^data\/startgg\/[^/]+\/events\/(.+)\/(attr|matches|standings|seeds)\.json$/);
    if (event) {
      if (event[1]!.includes('/class_phases/')) continue; // copies of lower brackets that are already in the main event
      const files = events.get(event[1]!) ?? {};
      files[event[2] as keyof Files] = oid;
      events.set(event[1]!, files);
    } else if (/^data\/startgg\/[^/]+\/users(\/\d+)?\.jsonl$/.test(file)) users.push(oid);
    else if (/^data\/startgg\/[^/]+\/manual\/user_merges\.json$/.test(file)) merges = oid;
  }
  return { events: [...events.values()], users, merges };
}

async function ensureCached(repo: string, oids: string[], label: string, batchSize: number): Promise<void> {
  const missing: string[] = [];
  const check = await git(repo, ['cat-file', '--batch-all-objects', '--batch-check=%(objectname) %(objecttype)', '--unordered']);
  const have = new Set<string>();
  for (const line of check.split('\n')) if (line.endsWith(' blob')) have.add(line.slice(0, 40));
  for (const oid of new Set(oids)) if (!have.has(oid)) missing.push(oid);
  if (!missing.length) return;
  log(`  downloading ${missing.length.toLocaleString('en')} ${label}`);
  let reported = 0;
  await fetchBlobs(repo, missing, batchSize, (done) => {
    if (done - reported < missing.length / 5 && done < missing.length) return;
    reported = done;
    log(`    ${Math.round((100 * done) / missing.length)}%`);
  });
}

export async function fetchMirror(game: GameConfig, store: Store): Promise<void> {
  const repo = path.join(CACHE_DIR, 'smash_database.git');
  if (!fs.existsSync(path.join(repo, 'HEAD'))) {
    fs.mkdirSync(repo, { recursive: true });
    await git(repo, ['init', '-q', '--bare', '.']);
    await git(repo, ['remote', 'add', 'origin', REPO]);
  }

  const remote = new Set((await git(repo, ['ls-remote', '--heads', 'origin', 'data-*'])).match(/data-[\w-]+$/gm) ?? []);
  const chosen: string[] = [];
  for (const [region, options] of Object.entries(BRANCHES)) {
    const branch = options.find((b) => remote.has(b));
    if (branch) chosen.push(branch);
    else log(`  warning: no branch for ${region} in the mirror, keeping its last known results`);
  }
  log(`${game.short}: updating ${chosen.length} regions from the smash_database mirror`);
  const refspecs = chosen.map((b) => `+refs/heads/${b}:refs/remotes/origin/${b}`);
  await git(repo, ['fetch', '-q', '--depth', '1', '--no-tags', '--filter=blob:none', 'origin', ...refspecs]);

  const trees = await Promise.all(
    chosen.map(async (b) => parseTree(await git(repo, ['ls-tree', '-r', '-z', `refs/remotes/origin/${b}`, 'data/startgg']))),
  );
  const events = trees.flatMap((t) => t.events).filter((f) => f.attr && f.matches);
  log(`  ${events.length.toLocaleString('en')} events listed`);

  const indexFiles = trees.flatMap((t) => [...t.users, ...(t.merges ? [t.merges] : [])]);
  await ensureCached(repo, [...events.map((f) => f.attr!), ...indexFiles], 'event attributes and player lists', 40_000);

  const merges: { old: number; new: number }[] = [];
  for await (const blob of readBlobs(repo, trees.flatMap((t) => (t.merges ? [t.merges] : []))))
    if (blob.data) merges.push(...(JSON.parse(blob.data.toString('utf8')) as { merges: typeof merges }).merges);
  const canonical = mergeResolver(merges);

  const attrs = new Map<string, Attr>();
  for await (const blob of readBlobs(repo, [...new Set(events.map((f) => f.attr!))]))
    if (blob.data) {
      const attr = JSON.parse(blob.data.toString('utf8')) as Attr;
      if (countsTowardsRatings(attr, game.minEntrants)) attrs.set(blob.oid, attr);
    }

  const known = store.revisions(SOURCE);
  const wanted = new Map<string, { attr: Attr; files: Files; revision: string }>();
  const current = new Set<string>();
  for (const files of events) {
    const attr = attrs.get(files.attr!);
    if (!attr || attr.timestamp > Date.now() / 1000) continue;
    const id = String(attr.event_id);
    if (current.has(id)) continue; // listed under two regions
    current.add(id);
    const revision = [files.attr, files.matches, files.standings, files.seeds].map((o) => (o ?? '').slice(0, 10)).join('-');
    if (known.get(id) !== revision) wanted.set(id, { attr, files, revision });
  }
  log(`  ${current.size.toLocaleString('en')} events count towards the ratings, ${wanted.size.toLocaleString('en')} new or changed`);

  const list = [...wanted.values()];
  const resultFiles = (e: (typeof list)[number]) => [e.files.matches, e.files.standings, e.files.seeds].filter((o) => o !== undefined);
  if (list.length) await ensureCached(repo, list.flatMap(resultFiles), 'result files', 500);

  const CHUNK = 250;
  for (let i = 0; i < list.length; i += CHUNK) {
    const chunk = list.slice(i, i + CHUNK);
    const parsed = new Map<string, { data: unknown[] }>();
    for await (const blob of readBlobs(repo, [...new Set(chunk.flatMap(resultFiles))]))
      if (blob.data) parsed.set(blob.oid, JSON.parse(blob.data.toString('utf8')) as { data: unknown[] });
    const read = <T>(oid: string | undefined) => ((oid && parsed.get(oid)?.data) || []) as T[];
    store.transaction(() => {
      for (const { attr, files, revision } of chunk)
        store.putEvent(
          toEventRecord(attr, read<Match>(files.matches), read(files.standings), read(files.seeds), revision, canonical),
        );
    });
    if ((i / CHUNK) % 8 === 7) log(`  stored ${(i + chunk.length).toLocaleString('en')} of ${list.length.toLocaleString('en')}`);
  }
  // Events that were withdrawn upstream. Skipped when a region is missing, or its results would all be dropped.
  if (chosen.length === Object.keys(BRANCHES).length)
    store.transaction(() => {
      for (const id of known.keys()) if (!current.has(id)) store.removeEvent(id);
    });

  const appearing = new Set((store.db.prepare('SELECT DISTINCT player FROM entries').all() as { player: string }[]).map((r) => r.player));
  for (const tree of trees)
    for await (const blob of readBlobs(repo, tree.users)) {
      if (!blob.data) continue;
      const lines = blob.data.toString('utf8').split('\n');
      store.transaction(() => {
        for (const line of lines) {
          if (!line) continue;
          const u = JSON.parse(line) as { user_id: number; gamer_tag: string | null; prefix: string | null; country: string | null; addr_state: string | null };
          const id = canonical(u.user_id);
          if (id !== String(u.user_id) || !appearing.has(id) || !u.gamer_tag) continue;
          const country = toCountryCode(u.country);
          store.putPlayer({ id, tag: u.gamer_tag, prefix: u.prefix || null, country, state: toStateCode(u.addr_state, country) });
        }
      });
    }
  store.setMeta('fetchedAt', new Date().toISOString());
}
