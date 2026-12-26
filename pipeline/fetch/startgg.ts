import type { GameConfig } from '../config.ts';
import { toCountryCode, toStateCode } from '../lib/countries.ts';
import { isRankedSingles } from '../lib/events.ts';
import { log } from '../lib/log.ts';
import type { EventRecord, Store } from '../store.ts';

/**
 * Results straight from start.gg's GraphQL API, used to bring Melee past the end of the open archive.
 * Limits (developer.start.gg/docs/rate-limits): 80 requests per 60 seconds, 1000 objects per request.
 * An interrupted run continues where it stopped, because every finished event is stored as soon as it is read.
 */

const ENDPOINT = 'https://api.start.gg/gql/alpha';
export const SOURCE = 'startgg';
const DAY = 86_400;
/** Results are often corrected or finalised late, so each run looks back this far. */
const LOOK_BACK_DAYS = 14;

export class StartggError extends Error {}

export interface ClientOptions {
  token: string;
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Milliseconds between requests. 800 keeps the average at 75 a minute. */
  spacing?: number;
}

export class StartggClient {
  private readonly options: Required<ClientOptions>;
  private nextAt = 0;
  requests = 0;

  constructor(options: ClientOptions) {
    this.options = {
      fetch: globalThis.fetch,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      spacing: 800,
      ...options,
    };
  }

  async query<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const { token, fetch, sleep, spacing } = this.options;
    for (let attempt = 1; ; attempt++) {
      const wait = this.nextAt - Date.now();
      if (wait > 0) await sleep(wait);
      this.nextAt = Date.now() + spacing;
      this.requests++;
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query, variables }),
      }).catch(() => null);
      if (response && (response.status === 401 || response.status === 403))
        throw new StartggError('start.gg refused the token. Check STARTGG_TOKEN: tokens expire after one year.');
      const body = (await response?.json().catch(() => null)) as { data?: T; errors?: { message: string }[]; message?: string } | null;
      if (response?.ok && body?.data && !body.errors) return body.data;
      const message = body?.errors?.[0]?.message ?? body?.message ?? `HTTP ${response?.status ?? 'connection failure'}`;
      if (/complexity/i.test(message)) throw new StartggError(`complexity: ${message}`);
      const temporary = !response || response.status === 429 || response.status >= 500 || /rate limit/i.test(message);
      if (!temporary || attempt >= 6) throw new StartggError(`start.gg: ${message}`);
      await sleep(Math.min(60_000, 2_000 * 2 ** attempt));
    }
  }

  /** Reads every page of a list, asking for smaller pages when start.gg says a request is too large. */
  async pages<T>(query: string, variables: Record<string, unknown>, perPage: number, pick: (data: any) => Page<T> | null): Promise<T[]> {
    for (let size = perPage; ; size = Math.floor(size / 2)) {
      try {
        const nodes: T[] = [];
        for (let page = 1, total = 1; page <= total; page++) {
          const result = pick(await this.query(query, { ...variables, page, perPage: size }));
          if (!result) break;
          nodes.push(...(result.nodes ?? []));
          total = result.pageInfo.totalPages;
        }
        return nodes;
      } catch (error) {
        if (!(error instanceof StartggError) || !error.message.startsWith('complexity') || size <= 1) throw error;
      }
    }
  }
}

interface Page<T> {
  pageInfo: { totalPages: number };
  nodes: T[] | null;
}

interface ApiTournament {
  name: string;
  startAt: number;
  countryCode: string | null;
  addrState: string | null;
  city: string | null;
  events: { id: number; name: string; slug: string; numEntrants: number | null; isOnline: boolean | null; state: string | null; startAt: number | null }[] | null;
}

interface ApiEntrant {
  id: number;
  initialSeedNum?: number | null;
  participants?: { player: { id: number; gamerTag: string | null; prefix: string | null; user: { location: { country: string | null; state: string | null } | null } | null } | null }[] | null;
}

export interface ApiSet {
  id: number | string;
  completedAt: number | null;
  winnerId: number | null;
  fullRoundText: string | null;
  slots: { entrant: { id: number } | null; standing: { stats: { score: { value: number | null } | null } | null } | null }[] | null;
  games: { selections: { entrant: { id: number } | null; character: { name: string } | null }[] | null }[] | null;
}

const TOURNAMENTS = `query Tournaments($game: [ID], $after: Timestamp, $before: Timestamp, $page: Int, $perPage: Int) {
  tournaments(query: {page: $page, perPage: $perPage, sortBy: "startAt asc", filter: {videogameIds: $game, afterDate: $after, beforeDate: $before, past: true}}) {
    pageInfo { totalPages }
    nodes { name startAt countryCode addrState city
      events(filter: {videogameId: $game, type: 1}) { id name slug numEntrants isOnline state startAt } }
  }
}`;

const STANDINGS = `query Standings($event: ID, $page: Int!, $perPage: Int!) {
  event(id: $event) { standings(query: {page: $page, perPage: $perPage}) {
    pageInfo { totalPages }
    nodes { placement entrant { id initialSeedNum participants { player { id gamerTag prefix user { location { country state } } } } } }
  } }
}`;

const SETS = `query Sets($event: ID, $page: Int!, $perPage: Int!) {
  event(id: $event) { sets(page: $page, perPage: $perPage, sortType: STANDARD, filter: {state: [3], hideEmpty: true}) {
    pageInfo { totalPages }
    nodes { id completedAt winnerId fullRoundText
      slots { entrant { id } standing { stats { score { value } } } }
      games { selections { entrant { id } character { name } } } }
  } }
}`;

export function toSets(sets: ApiSet[], playerOf: Map<number, string>): Pick<EventRecord, 'sets' | 'characters'> {
  const characters = new Map<string, number>();
  const rows = sets
    .slice()
    .sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0))
    .flatMap((s) => {
      const winner = s.slots?.find((x) => x.entrant?.id === s.winnerId);
      const loser = s.slots?.find((x) => x.entrant && x.entrant.id !== s.winnerId);
      const winnerId = winner?.entrant && playerOf.get(winner.entrant.id);
      const loserId = loser?.entrant && playerOf.get(loser.entrant.id);
      const winnerScore = winner?.standing?.stats?.score?.value ?? null;
      const loserScore = loser?.standing?.stats?.score?.value ?? null;
      if (!winnerId || !loserId || winnerId === loserId || (winnerScore ?? 0) < 0 || (loserScore ?? 0) < 0) return [];
      for (const game of s.games ?? [])
        for (const pick of game.selections ?? []) {
          const player = pick.entrant && playerOf.get(pick.entrant.id);
          if (!player || !pick.character || /^random/i.test(pick.character.name)) continue;
          const key = `${player}\t${pick.character.name}`;
          characters.set(key, (characters.get(key) ?? 0) + 1);
        }
      return [{ winner: winnerId, loser: loserId, winnerScore, loserScore, round: s.fullRoundText }];
    });
  return {
    sets: rows,
    characters: [...characters].map(([key, games]) => {
      const [player = '', character = ''] = key.split('\t');
      return { player, character, games };
    }),
  };
}

export async function fetchStartgg(game: GameConfig, store: Store, client: StartggClient, now = Date.now() / 1000): Promise<void> {
  const from = Number(store.getMeta('startggThrough') ?? store.getMeta('archiveThrough') ?? now - 365 * DAY) - LOOK_BACK_DAYS * DAY;
  log(`${game.short}: reading start.gg from ${new Date(from * 1000).toISOString().slice(0, 10)}`);
  const known = new Set((store.db.prepare('SELECT id FROM events').all() as { id: string }[]).map((r) => r.id));
  // A month at a time, so that progress is kept and start.gg's limit on result windows is never reached.
  for (let after = from; after < now; after += 30 * DAY) {
    const before = Math.min(now, after + 30 * DAY);
    const tournaments = await client.pages<ApiTournament>(
      TOURNAMENTS, { game: [game.startggVideogameId], after: Math.floor(after), before: Math.floor(before) }, 50, (d) => d.tournaments);
    let added = 0;
    for (const t of tournaments)
      for (const e of t.events ?? []) {
        const id = e.slug.replace(/^tournament\//, '').replace('/event/', '/');
        if (known.has(id) || e.isOnline || e.state !== 'COMPLETED') continue;
        if ((e.numEntrants ?? 0) < game.minEntrants || !isRankedSingles(e.name)) continue;
        const standings = await client.pages<{ placement: number; entrant: ApiEntrant | null }>(STANDINGS, { event: e.id }, 100, (d) => d.event?.standings);
        const playerOf = new Map<number, string>();
        const entries: EventRecord['entries'] = [];
        const players: Parameters<Store['putPlayer']>[0][] = [];
        for (const { placement, entrant } of standings) {
          const player = entrant?.participants?.length === 1 ? entrant.participants[0]!.player : null;
          if (!entrant || !player?.gamerTag) continue;
          playerOf.set(entrant.id, String(player.id));
          entries.push({ player: String(player.id), place: placement, seed: entrant.initialSeedNum ?? null });
          const country = toCountryCode(player.user?.location?.country);
          players.push({ id: String(player.id), tag: player.gamerTag, prefix: player.prefix || null, country, state: toStateCode(player.user?.location?.state, country) });
        }
        const sets = await client.pages<ApiSet>(SETS, { event: e.id }, 20, (d) => d.event?.sets);
        const country = toCountryCode(t.countryCode);
        store.transaction(() => {
          store.putEvent({
            id, tournament: t.name, name: e.name, url: `https://www.start.gg/${e.slug}`, start: e.startAt ?? t.startAt, country,
            state: toStateCode(t.addrState, country), city: t.city, entrants: e.numEntrants ?? 0, source: SOURCE, revision: '1',
            ...toSets(sets, playerOf), entries,
          });
          for (const p of players) store.putPlayer(p);
        });
        known.add(id);
        added++;
      }
    store.setMeta('startggThrough', String(Math.floor(before)));
    log(`  ${new Date(before * 1000).toISOString().slice(0, 10)}: ${added} new events, ${client.requests} requests so far`);
  }
  store.setMeta('fetchedAt', new Date().toISOString());
}
