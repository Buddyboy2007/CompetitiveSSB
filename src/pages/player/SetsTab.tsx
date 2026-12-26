import { useState } from 'react';
import { Select } from '../../components/Select.tsx';
import { fold } from '../../filters.ts';
import { formatNumber } from '../../format.ts';
import type { TabProps } from '../PlayerPage.tsx';
import { Opponent, SetTable } from './parts.tsx';

const PAGE = 50;
const RESULTS = [{ value: '', label: 'Wins and losses' }, { value: 'won', label: 'Wins' }, { value: 'lost', label: 'Losses' }];

export function SetsTab({ game, player, players, shard, events }: TabProps) {
  const [search, setSearch] = useState('');
  const [result, setResult] = useState('');
  const [count, setCount] = useState(PAGE);
  const byId = new Map(players.map((p) => [p.id, p]));
  const wanted = fold(search);
  const rows = (shard.players[player.id]?.sets ?? []).filter(
    ([, id, , won]) => (!result || (result === 'won') === (won === 1)) && (!wanted || fold(byId.get(id)?.tag ?? shard.tags[id] ?? '').includes(wanted)),
  );
  return (
    <section>
      <form className="filters" role="search" aria-label="Filter sets" onSubmit={(e) => e.preventDefault()}>
        <div className="field field-search">
          <label htmlFor="opponent-search">Opponent</label>
          <input
            id="opponent-search"
            type="search"
            placeholder="Search by tag"
            autoComplete="off"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCount(PAGE);
            }}
          />
        </div>
        <Select
          label="Result"
          value={result}
          options={RESULTS}
          onChange={(value) => {
            setResult(value);
            setCount(PAGE);
          }}
        />
      </form>
      {rows.length ? (
        <SetTable rows={rows.slice(0, count)} events={events} label={`Sets ${player.tag} played`} opponent={(id) => <Opponent id={id} game={game} players={byId} shard={shard} />} />
      ) : (
        <p className="notice" role="status">
          No sets match.
        </p>
      )}
      {rows.length > 0 && (
        <p className="count" role="status">
          Showing {formatNumber(Math.min(count, rows.length))} of {formatNumber(rows.length)}
        </p>
      )}
      {count < rows.length && (
        <button type="button" className="button more" onClick={() => setCount(count + PAGE)}>
          Show {Math.min(PAGE, rows.length - count)} more
        </button>
      )}
    </section>
  );
}
