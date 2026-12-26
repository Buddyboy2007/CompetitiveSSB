import { GAMES, GAME_IDS } from '../config.ts';
import { Store } from '../store.ts';
import { predictionQuality } from './engine.ts';
import { loadEvents } from './load.ts';

/** Compares rating settings by how well they predict later sets. Run with: node pipeline/rate/calibrate.ts [game] */
const game = GAME_IDS.find((g) => g === process.argv[2]) ?? 'melee';
const store = new Store(game);
const events = loadEvents(store);
store.close();
const from = events[Math.floor(events.length * 0.6)]!.start;
console.log(GAMES[game].name, events.length, 'events, scored from', new Date(from * 1000).toISOString().slice(0, 10));
const grid = process.argv[3]
  ? [process.argv[3].split(',').map(Number)]
  : [[0.5, 350, 0.06, 20], [0.5, 350, 0.06, 35], [0.5, 350, 0.06, 50], [0.5, 350, 0.06, 70], [0.5, 350, 0.06, 100], [0.5, 450, 0.06, 35], [0.5, 450, 0.06, 50], [0.3, 350, 0.06, 50], [0.9, 350, 0.06, 50], [0.5, 350, 0.12, 50], [0.5, 350, 0.2, 35], [0.5, 350, 0.3, 35]];
for (const [tau, rd, volatility, drift] of grid as [number, number, number, number][]) {
  const q = predictionQuality(events, { tau, driftPerMonth: drift, initial: { rating: 1500, rd, volatility } }, from);
  console.log(`tau ${tau}  rd ${rd}  vol ${volatility}  drift ${drift}  →  log loss ${q.logLoss.toFixed(4)}  accuracy ${(q.accuracy * 100).toFixed(1)}%  (${q.sets} sets)`);
}
