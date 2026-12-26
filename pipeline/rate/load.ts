import type { Store } from '../store.ts';
import { isRankedSingles } from '../lib/events.ts';
import type { RatedEvent } from './engine.ts';

/** Reads every event that counts, with its sets, oldest first. Names are checked again here so a changed rule applies without a new download. */
export function loadEvents(store: Store): RatedEvent[] {
  const rows = store.db.prepare('SELECT id, name, start FROM events ORDER BY start, id').all() as { id: string; name: string; start: number }[];
  const events = new Map(rows.filter((r) => isRankedSingles(r.name)).map((r) => [r.id, { id: r.id, start: r.start, sets: [] as [string, string][] }]));
  for (const row of store.db.prepare('SELECT event, winner, loser FROM sets ORDER BY event, seq').iterate()) {
    const s = row as { event: string; winner: string; loser: string };
    events.get(s.event)?.sets.push([s.winner, s.loser]);
  }
  return [...events.values()].filter((e) => e.sets.length > 0);
}
