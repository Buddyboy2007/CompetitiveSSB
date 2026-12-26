import { afterBreak, expectedScore, update, type Rating, type Result, type Settings } from './glicko2.ts';

export interface RatedEvent {
  id: string;
  /** Unix seconds */
  start: number;
  /** Winner and loser of each set, in playing order */
  sets: readonly (readonly [winner: string, loser: string])[];
}

export interface Snapshot extends Rating {
  /** Unix seconds of the player's most recent event */
  lastPlayed: number;
}

export interface EventOutcome {
  event: RatedEvent;
  /** Everyone who played a set, with their rating before and after. */
  changes: Map<string, { before: Rating; after: Rating }>;
}

/** Works through events in date order. `onEvent` sees each one as it is rated. */
export function rateEvents(events: Iterable<RatedEvent>, settings: Settings, onEvent?: (outcome: EventOutcome) => void): Map<string, Snapshot> {
  const players = new Map<string, Snapshot>();
  for (const event of events) {
    const before = new Map<string, Rating>();
    const results = new Map<string, Result[]>();
    const arrive = (id: string): Rating => {
      let rating = before.get(id);
      if (!rating) {
        const known = players.get(id);
        rating = known ? afterBreak(known, event.start - known.lastPlayed, settings) : settings.initial;
        before.set(id, rating);
        results.set(id, []);
      }
      return rating;
    };
    for (const [winner, loser] of event.sets) {
      const w = arrive(winner);
      const l = arrive(loser);
      results.get(winner)!.push({ opponent: l, score: 1 });
      results.get(loser)!.push({ opponent: w, score: 0 });
    }
    const changes: EventOutcome['changes'] = new Map();
    for (const [id, rating] of before) {
      const { rating: value, rd, volatility } = update(rating, results.get(id)!, settings);
      players.set(id, { rating: value, rd, volatility, lastPlayed: event.start });
      changes.set(id, { before: rating, after: { rating: value, rd, volatility } });
    }
    onEvent?.({ event, changes });
  }
  return players;
}

/** How well the ratings predicted sets that had not been played yet. Lower log loss is better; guessing scores 0.693. */
export function predictionQuality(events: RatedEvent[], settings: Settings, from: number): { sets: number; logLoss: number; accuracy: number } {
  let sets = 0;
  let loss = 0;
  let right = 0;
  rateEvents(events, settings, ({ event, changes }) => {
    if (event.start < from) return;
    for (const [winner, loser] of event.sets) {
      const w = changes.get(winner)!.before;
      const l = changes.get(loser)!.before;
      if (w === settings.initial || l === settings.initial) continue; // a newcomer can't be predicted
      const p = expectedScore(w, l);
      sets++;
      loss -= Math.log(p);
      if (p > 0.5) right++;
      else if (p === 0.5) right += 0.5;
    }
  });
  return { sets, logLoss: loss / sets, accuracy: right / sets };
}
