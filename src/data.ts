import { useEffect, useMemo, useState } from 'react';
import { regionOf, type Region } from '../pipeline/lib/countries.ts';
import type { GameId, HandEntry, RankingsFile } from './shared.ts';

export interface Player {
  id: string;
  tag: string;
  country: string | null;
  state: string | null;
  region: Region | null;
  /** Main, secondary, tertiary */
  characters: string[];
  wins: number | null;
  losses: number | null;
  rating: number;
  margin: number | null;
  change: number | null;
  active: boolean;
  events: number | null;
  /** Set when the entry was typed in by hand rather than worked out from tournament results */
  addedByHand: HandEntry | null;
}

export interface Loaded<T> {
  data: T | null;
  failed: boolean;
  retry: () => void;
}

const cache = new Map<string, Promise<unknown>>();

export function clearDataCache(): void {
  cache.clear();
}

function load<T>(path: string): Promise<T> {
  const known = cache.get(path);
  if (known) return known as Promise<T>;
  const request = fetch(`${import.meta.env.BASE_URL}data/${path}`).then((response) => {
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json() as Promise<T>;
  });
  cache.set(path, request);
  request.catch(() => cache.delete(path));
  return request;
}

/** Loads one of the generated data files. Pass null to load nothing. */
export function useData<T>(path: string | null): Loaded<T> {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ path: string; data: T | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!path) return;
    let current = true;
    load<T>(path).then(
      (data) => current && setState({ path, data, failed: false }),
      () => current && setState({ path, data: null, failed: true }),
    );
    return () => void (current = false);
  }, [path, attempt]);
  const mine = state && state.path === path ? state : null;
  return {
    data: mine?.data ?? null,
    failed: mine?.failed ?? false,
    retry: () => {
      setState(null);
      setAttempt((n) => n + 1);
    },
  };
}

export function toPlayers(file: RankingsFile): Player[] {
  return file.players.map(([id, tag, country, state, characters, wins, losses, rating, margin, change, active, events]) => ({
    id, tag, country, state, region: regionOf(country), characters: characters.map((c) => file.characters[c]!),
    wins, losses, rating, margin, change, active: active === 1, events, addedByHand: file.addedByHand[id] ?? null,
  }));
}

export function usePlayers(game: GameId): Loaded<Player[]> {
  const file = useData<RankingsFile>(`${game}/rankings.json`);
  const data = useMemo(() => (file.data ? toPlayers(file.data) : null), [file.data]);
  return { ...file, data };
}
