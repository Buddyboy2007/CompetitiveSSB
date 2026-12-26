import { useData, type Loaded, type Player } from './data.ts';
import { shardOf, type EventRow, type GameId, type PlayerEvent, type SetTournament, type ShardFile } from './shared.ts';

export interface Results {
  shard: ShardFile;
  events: EventRow[];
}

/** Turns the tournaments given with an entry into the same shape as downloaded results, newest first. */
export function resultsFrom(id: string, tournaments: SetTournament[]): Results {
  const played = tournaments.map(([, , , place, rating], i): PlayerEvent => [i, place, null, rating, i ? rating - tournaments[i - 1]![4] : null, null, null]);
  return {
    shard: { players: { [id]: { events: played.reverse(), sets: [] } }, tags: {} },
    events: tournaments.map(([name, start, entrants]) => [name, null, start, '', entrants, null]),
  };
}

/** A player's tournaments and sets. `data` stays null for a player who has none here. */
export function useResults(game: GameId, player: Player | null): Loaded<Results> {
  const stored = player && !player.addedByHand;
  const shard = useData<ShardFile>(stored ? `${game}/players/${shardOf(player.id)}.json` : null);
  const events = useData<EventRow[]>(stored ? `${game}/events.json` : null);
  const failed = [shard, events].find((s) => s.failed);
  const given = player?.addedByHand?.tournaments;
  const data = given?.length ? resultsFrom(player!.id, given) : shard.data && events.data ? { shard: shard.data, events: events.data } : null;
  return { data, failed: Boolean(failed), retry: () => failed?.retry() };
}
