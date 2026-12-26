import { Link } from 'react-router';
import { RatingChart } from '../../components/RatingChart.tsx';
import { formatNumber, formatRecord, formatWinRate } from '../../format.ts';
import type { PlayerSet } from '../../shared.ts';
import type { TabProps } from '../PlayerPage.tsx';
import { EventTable, historyOf, Opponent, SetTable } from './parts.tsx';

/** The strongest opponents beaten, one win each. Opponents whose rating hadn't settled don't count. */
function bestWins(sets: PlayerSet[], count = 5): PlayerSet[] {
  const seen = new Set<string>();
  return sets
    .filter((s) => s[3] === 1 && s[2] !== null)
    .sort((a, b) => b[2]! - a[2]!)
    .filter((s) => !seen.has(s[1]) && seen.add(s[1]))
    .slice(0, count);
}

export function OverviewTab({ game, player, players, shard, events }: TabProps) {
  const detail = shard.players[player.id];
  if (!detail) return <p className="notice">No results on record.</p>;
  const byId = new Map(players.map((p) => [p.id, p]));
  const history = historyOf(detail, events);
  const peak = Math.max(...history.map((p) => p.rating));
  const wins = bestWins(detail.sets);
  return (
    <>
      <dl className="stats">
        {player.wins !== null && (
          <>
            <div>
              <dt>Sets won and lost</dt>
              <dd>{formatRecord(player)}</dd>
            </div>
            <div>
              <dt>Win rate</dt>
              <dd>{formatWinRate(player)}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Tournaments</dt>
          <dd>{formatNumber(detail.events.length)}</dd>
        </div>
        <div>
          <dt>Highest rating</dt>
          <dd>{peak}</dd>
        </div>
      </dl>
      <section>
        <h2>Rating history</h2>
        <RatingChart series={[{ name: player.tag, points: history }]} />
      </section>
      {detail.sets.length > 0 && (
        <section>
          <h2>Best wins</h2>
          {wins.length ? (
            <SetTable rows={wins} events={events} label="Best wins" opponent={(id) => <Opponent id={id} game={game} players={byId} shard={shard} />} />
          ) : (
            <p className="muted">No wins on record.</p>
          )}
        </section>
      )}
      <section>
        <h2>Latest tournaments</h2>
        <EventTable rows={detail.events.slice(0, 5)} events={events} label="Latest tournaments" />
        {detail.events.length > 5 && (
          <Link className="button" to="?tab=events" replace>
            All {formatNumber(detail.events.length)} tournaments
          </Link>
        )}
      </section>
    </>
  );
}
