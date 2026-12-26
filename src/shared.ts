/** Shapes of the generated data files. The pipeline writes them and the site reads them. */

export const SITE_NAME = 'CompetitiveSSB';

export type GameId = 'melee' | 'ultimate';

export interface GameInfo {
  id: GameId;
  name: string;
  short: string;
  minEntrants: number;
  /** ISO dates */
  through: string;
  activeSince: string;
  refreshedAt: string;
  events: number;
  sets: number;
  ranked: number;
  active: number;
  /** How often the higher-rated player won, over the most recent two fifths of events */
  accuracy: number;
  seasons: string[];
  /** Newest result in each part of the world, as ISO dates */
  regions: [region: string, through: string][];
}

export interface SiteIndex {
  games: Record<GameId, GameInfo>;
}

/** One player in rankings.json, as an array to keep the file small. */
export type PlayerRow = [
  id: string,
  tag: string,
  country: string | null,
  state: string | null,
  /** Main, secondary and tertiary, as indexes into `characters` */
  characters: number[],
  /** Null when added by hand without a record */
  wins: number | null,
  losses: number | null,
  rating: number,
  /** Half the width of the 95% range; null when the rating was added by hand */
  margin: number | null,
  /** Rating change over three months; null when there is nothing to compare with */
  change: number | null,
  active: 0 | 1,
  /** Ranked events played; null when added by hand without any */
  events: number | null,
];

/** A tournament given with an entry in added-by-hand.json, not downloaded. */
export type SetTournament = [name: string, start: number, entrants: number, place: number, rating: number];

export interface HandEntry {
  note: string | null;
  /** Set when the rating is only a limit: somewhere under it, or at least that high */
  limit: 'under' | 'over' | null;
  /** Oldest first */
  tournaments: SetTournament[];
}

export interface RankingsFile {
  characters: string[];
  /** Highest rating first */
  players: PlayerRow[];
  /** Entries that did not come from tournament results, by player id */
  addedByHand: Record<string, HandEntry>;
}

export interface SeasonFile {
  season: string;
  players: [id: string, rating: number, wins: number, losses: number][];
}

/** `bracket` is only set when the tournament had more than one that counts. */
export type EventRow = [tournament: string, bracket: string | null, start: number, place: string, entrants: number, path: string | null];

/** `rating` and `change` are null until the player's rating had settled. */
export type PlayerEvent = [event: number, place: number | null, seed: number | null, rating: number | null, change: number | null, wins: number | null, losses: number | null];

/** `opponentRating` is what the opponent arrived at the event with, or null if it hadn't settled. */
export type PlayerSet = [event: number, opponent: string, opponentRating: number | null, won: 0 | 1, score: string | null, round: string | null];

export interface PlayerDetail {
  /** Newest first */
  events: PlayerEvent[];
  sets: PlayerSet[];
}

export interface ShardFile {
  players: Record<string, PlayerDetail>;
  /** Tags of opponents who are not in rankings.json */
  tags: Record<string, string>;
}

/** Player details are spread over this many files, so opening one player doesn't download them all. */
export const SHARDS = 1024;

/** Which file holds a player. */
export function shardOf(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return (hash >>> 0) % SHARDS;
}

export function characterSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
