import type { Player } from './data.ts';

export const STATUSES = ['active', 'inactive', 'all'] as const;
export type Status = (typeof STATUSES)[number];

export interface Filters {
  search: string;
  region: string;
  country: string;
  state: string;
  character: string;
  /** "main" leaves out players who only play the chosen character second or third */
  role: '' | 'main';
  status: Status;
  /** Empty for the current ratings, otherwise a finished half-year such as "2026 H1" */
  season: string;
}

const KEYS = { search: 'q', region: 'region', country: 'country', state: 'state', character: 'character', role: 'role', status: 'status', season: 'season' } as const;

export function readFilters(params: URLSearchParams): Filters {
  const get = (key: keyof typeof KEYS) => params.get(KEYS[key]) ?? '';
  const status = STATUSES.find((s) => s === get('status')) ?? 'active';
  return { search: get('search'), region: get('region'), country: get('country'), state: get('state'), character: get('character'), role: get('role') === 'main' ? 'main' : '', status, season: get('season') };
}

/** Applies a change and drops choices it makes meaningless, such as a state after switching country. */
export function changeFilter(params: URLSearchParams, key: keyof Filters, value: string): URLSearchParams {
  const next = new URLSearchParams(params);
  const set = (k: keyof Filters, v: string) => (v && !(k === 'status' && v === 'active') ? next.set(KEYS[k], v) : next.delete(KEYS[k]));
  set(key, value);
  if (key === 'region') set('country', '');
  if (key === 'region' || key === 'country') set('state', '');
  if (key === 'character' && !value) set('role', '');
  if (key === 'season' && value) set('status', '');
  return next;
}

export function isFiltered(f: Filters): boolean {
  return Boolean(f.search || f.region || f.country || f.state || f.character || f.season || f.status !== 'active');
}

/** Lower-case, without accents, so "acola" finds "ácola". */
export const fold = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function matchesTag(player: { tag: string }, search: string): boolean {
  return fold(player.tag).includes(fold(search));
}

export interface Ranked<T> {
  rank: number;
  player: T;
}

/** Ranks players within the chosen filters. Searching narrows what is shown but keeps those ranks. */
export function rankPlayers<T extends Player>(players: T[], filters: Filters): Ranked<T>[] {
  const pool = players.filter(
    (p) =>
      (filters.season || filters.status === 'all' || p.active === (filters.status === 'active')) &&
      (!filters.region || p.region === filters.region) &&
      (!filters.country || p.country === filters.country) &&
      (!filters.state || p.state === filters.state) &&
      (!filters.character || (filters.role === 'main' ? p.characters[0] === filters.character : p.characters.includes(filters.character))),
  );
  const ranked = pool.map((player, i) => ({ rank: i + 1, player }));
  return filters.search.trim() ? ranked.filter((r) => matchesTag(r.player, filters.search)) : ranked;
}
