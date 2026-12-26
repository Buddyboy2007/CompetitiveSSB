import { Link } from 'react-router';
import { Change } from '../../components/Change.tsx';
import type { ChartPoint } from '../../components/RatingChart.tsx';
import type { Player } from '../../data.ts';
import { formatDate, formatNumber, formatPlace, formatRecord } from '../../format.ts';
import type { EventRow, GameId, PlayerDetail, PlayerEvent, PlayerSet, ShardFile } from '../../shared.ts';

export const eventTitle = ([tournament, bracket]: EventRow) => (bracket ? `${tournament}: ${bracket}` : tournament);

export function EventLink({ event }: { event: EventRow }) {
  const path = event[5];
  return path ? <a href={`https://www.start.gg/tournament/${path}`}>{eventTitle(event)}</a> : <>{eventTitle(event)}</>;
}

/** Links to an opponent's page when they are rated; otherwise just their tag. */
export function Opponent({ id, game, players, shard }: { id: string; game: GameId; players: Map<string, Player>; shard: ShardFile }) {
  const known = players.get(id);
  return known ? <Link to={`/${game}/player/${encodeURIComponent(id)}`}>{known.tag}</Link> : <>{shard.tags[id] ?? 'Unknown player'}</>;
}

export function EventTable({ rows, events, label }: { rows: PlayerEvent[]; events: EventRow[]; label: string }) {
  return (
    <table className="list events" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Tournament</th>
          <th scope="col" className="num">Placed</th>
          <th scope="col" className="num col-wide">Seed</th>
          <th scope="col" className="num col-wide">Sets</th>
          <th scope="col" className="num">Rating</th>
          <th scope="col" className="num">Change</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([index, place, seed, rating, change, wins, losses]) => {
          const event = events[index]!;
          return (
            <tr key={index}>
              <td>
                <EventLink event={event} />
                <small>
                  {formatDate(event[2])}
                  {event[3] && ` · ${event[3]}`}
                </small>
              </td>
              <td className="num">
                {place ? formatPlace(place) : '–'}
                <small>of {formatNumber(event[4])}</small>
              </td>
              <td className="num col-wide">{seed ?? '–'}</td>
              <td className="num col-wide">{formatRecord({ wins, losses })}</td>
              <td className="num">{rating ?? '–'}</td>
              <td className="num">
                <Change value={change} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

interface SetTableProps {
  rows: PlayerSet[];
  events: EventRow[];
  label: string;
  opponent: (id: string) => React.ReactNode;
}

export function SetTable({ rows, events, label, opponent }: SetTableProps) {
  return (
    <table className="list sets" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Result</th>
          <th scope="col">Opponent</th>
          <th scope="col" className="num">Their rating</th>
          <th scope="col">Tournament</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([index, id, rating, won, score, round], i) => (
          <tr key={`${index}-${i}`}>
            <td>
              <span className={`result ${won ? 'won' : 'lost'}`}>{won ? 'Won' : 'Lost'}</span> {score && (won ? score : score.split('-').reverse().join('-')).replace('-', '–')}
            </td>
            <td>{opponent(id)}</td>
            <td className="num">{rating ?? '–'}</td>
            <td>
              <EventLink event={events[index]!} />
              <small>
                {formatDate(events[index]![2])}
                {round && ` · ${round}`}
              </small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Oldest first, leaving out events before the player's rating settled. */
export function historyOf(detail: PlayerDetail, events: EventRow[]): ChartPoint[] {
  return detail.events
    .flatMap(([index, , , rating]) => (rating === null ? [] : [{ time: events[index]![2], rating, event: eventTitle(events[index]!) }]))
    .reverse();
}
