import { useState } from 'react';
import type { TabProps } from '../PlayerPage.tsx';
import { EventTable } from './parts.tsx';

const PAGE = 50;

export function EventsTab({ player, shard, events }: TabProps) {
  const [count, setCount] = useState(PAGE);
  const rows = shard.players[player.id]?.events ?? [];
  return (
    <section>
      <EventTable rows={rows.slice(0, count)} events={events} label={`Tournaments ${player.tag} played`} />
      {count < rows.length && (
        <button type="button" className="button more" onClick={() => setCount(count + PAGE)}>
          Show {Math.min(PAGE, rows.length - count)} more
        </button>
      )}
    </section>
  );
}
