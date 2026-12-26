import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type GameId = 'melee' | 'ultimate';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE_DIR = path.join(ROOT, 'data', 'cache');
export const STORE_DIR = path.join(ROOT, 'data', 'store');
export const PUBLIC_DATA_DIR = path.join(ROOT, 'public', 'data');

export interface GameConfig {
  id: GameId;
  name: string;
  short: string;
  /** An in-person singles event counts towards the ratings at this size. */
  minEntrants: number;
  startggVideogameId: number;
}

export const GAMES: Record<GameId, GameConfig> = {
  melee: { id: 'melee', name: 'Super Smash Bros. Melee', short: 'SSBM', minEntrants: 64, startggVideogameId: 1 },
  ultimate: { id: 'ultimate', name: 'Super Smash Bros. Ultimate', short: 'SSBU', minEntrants: 64, startggVideogameId: 1386 },
};

export const GAME_IDS = Object.keys(GAMES) as GameId[];
