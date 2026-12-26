import { formatNumber, formatShare } from '../format.ts';

/** Wins and losses in one bar, capped with the win rate. The strip along the bottom fills up to that rate. */
export function RecordBar({ wins, losses }: { wins: number | null; losses: number | null }) {
  if (wins === null || losses === null || !(wins + losses)) return <span className="muted">–</span>;
  return (
    <span className="record">
      <span className="record-sets">
        <span>
          <b>{formatNumber(wins)}</b>
          <abbr title="won">W</abbr>
        </span>{' '}
        <span>
          <b>{formatNumber(losses)}</b>
          <abbr title="lost">L</abbr>
        </span>
        <i className="record-fill" style={{ width: `${(100 * wins) / (wins + losses)}%` }} />
      </span>{' '}
      <span className="record-rate">{formatShare(wins, losses)}</span>
    </span>
  );
}
