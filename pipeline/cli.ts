import fs from 'node:fs';
import path from 'node:path';
import { GAME_IDS, GAMES, ROOT, type GameId } from './config.ts';
import { fetchArchive } from './fetch/archive.ts';
import { fetchMirror } from './fetch/mirror.ts';
import { fetchStartgg, StartggClient } from './fetch/startgg.ts';
import { log } from './lib/log.ts';
import { Store } from './store.ts';

const [command = 'help', only] = process.argv.slice(2);
const games = only ? GAME_IDS.filter((g) => g === only) : GAME_IDS;

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

async function fetchGame(id: GameId): Promise<void> {
  const store = new Store(id);
  try {
    if (id === 'ultimate') return await fetchMirror(GAMES.ultimate, store);
    await fetchArchive(GAMES.melee, store);
    const token = process.env.STARTGG_TOKEN?.trim();
    if (token) await fetchStartgg(GAMES.melee, store, new StartggClient({ token }));
    else log('  no STARTGG_TOKEN set, so Melee stops where the archive ends (see README)');
  } finally {
    store.close();
  }
}

async function rateGame(id: GameId): Promise<void> {
  const { rateAndPublish } = await import('./rate/publish.ts');
  await rateAndPublish(GAMES[id]);
}

if (!['refresh', 'fetch', 'rate'].includes(command) || !games.length) {
  console.log('Usage: npm run refresh | npm run fetch | npm run rate   (add "-- melee" or "-- ultimate" for one game)');
  process.exit(command === 'help' ? 0 : 1);
}
if (command !== 'rate') await Promise.all(games.map(fetchGame));
if (command !== 'fetch') for (const id of games) await rateGame(id);
log('done');
