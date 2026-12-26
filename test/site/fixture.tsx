import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { vi } from 'vitest';
import { App } from '../../src/App.tsx';
import type { EventRow, PlayerRow, RankingsFile, ShardFile, SiteIndex } from '../../src/shared.ts';

const DAY = 86_400;
const JAN = Date.UTC(2026, 0, 1) / 1000;
const characters = ['Fox', 'Ganondorf', 'Roy', 'Kazuya', 'Steve'];

const named: PlayerRow[] = [
  ['1', 'Ace', 'US', 'WA', [0, 4], 90, 10, 2700, 100, 25, 1, 20],
  ['2', 'Brisa', 'CL', null, [4], 80, 20, 2600, 110, -12, 1, 18],
  ['lancero', 'Lancero', 'CL', null, [1, 2, 3], 518, 28, 2500, null, null, 1, 2],
  ['3', 'Ácola', 'JP', null, [], 70, 30, 2400, 120, 0, 1, 15],
  ['4', 'Dormant', 'US', 'TX', [0], 60, 40, 2300, 300, null, 0, 12],
  ['by-hand', 'Low/Tier', null, null, [0], null, null, 1000, null, null, 0, null],
];
/** 240 more active players from Germany, to test paging. */
const crowd: PlayerRow[] = Array.from({ length: 240 }, (_, i) => [`c${i}`, `Crowd ${i}`, 'DE', null, [0], 5, 5, 2200 - i, 150, 1, 1, 4]);

export const rankings: RankingsFile = { characters, players: [...named, ...crowd], addedByHand: { lancero: { note: 'Started getting good after 2021.', limit: null, tournaments: [['Made-up Open 1', JAN - 400 * DAY, 72, 49, 900], ['Made-up Open 2', JAN, 80, 3, 2500]] }, 'by-hand': { note: 'Stopped playing in 2022.', limit: 'under', tournaments: [] } } };

const gameInfo = (id: 'melee' | 'ultimate', name: string, through: string) => ({
  id, name, short: id, minEntrants: 64, through, activeSince: '2025-12-01', refreshedAt: '2026-06-01T00:00:00Z', events: 70, sets: 9000, ranked: 244, active: 243,
  accuracy: 0.785, seasons: ['2026 H1', '2025 H2'], regions: [['Asia', through]] as [string, string][],
});
export const index: SiteIndex = { games: { melee: gameInfo('melee', 'Super Smash Bros. Melee', '2024-06-22'), ultimate: gameInfo('ultimate', 'Super Smash Bros. Ultimate', '2026-06-01') } };

export const events: EventRow[] = Array.from({ length: 60 }, (_, i) => [`Weekly ${i + 1}`, i === 59 ? 'Main bracket' : null, JAN + i * DAY, 'Seattle, WA', 64, `weekly-${i + 1}/event/singles`]);
const shard: ShardFile = {
  players: {
    1: {
      events: events.map((_, i) => [i, 1, 2, i ? 2100 + i * 10 : null, i > 1 ? 10 : null, 2, 0] as ShardFile['players'][string]['events'][number]).reverse(),
      sets: events.flatMap((_, i) => [[i, '2', 2600, i % 3 ? 1 : 0, '3-1', 'Grand Final'], [i, '99', null, 1, null, null]] as ShardFile['players'][string]['sets']).reverse(),
    },
    2: { events: events.slice(0, 5).map((_, i) => [i, 2, 1, 2500 + i, 1, 1, 1] as ShardFile['players'][string]['events'][number]).reverse(), sets: [] },
  },
  tags: { 99: 'Passing Stranger' },
};

export const files: Record<string, unknown> = {
  'index.json': index,
  'ultimate/rankings.json': rankings,
  'melee/rankings.json': { characters: ['Marth'], players: [['m1', 'Meleer', 'SE', null, [0], 9, 1, 2650, 90, 3, 1, 9]], addedByHand: {} } satisfies RankingsFile,
  'ultimate/events.json': events,
  'ultimate/seasons/2025-H2.json': { season: '2025 H2', players: [['2', 2555, 30, 4], ['4', 2350, 20, 9]] },
};

/** Opens the app at an address, with the network replaced by the files above. `broken` paths fail until removed. */
export function openApp(address: string, broken = new Set<string>()) {
  const fetch = vi.fn(async (url: string) => {
    const path = url.replace(/^.*\/data\//, '');
    const body = /\/players\/\d+\.json$/.test(path) ? shard : files[path];
    return body && ![...broken].some((b) => path.includes(b)) ? new Response(JSON.stringify(body)) : new Response('gone', { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);
  let where = '';
  const Where = () => {
    const l = useLocation();
    where = l.pathname + l.search;
    return null;
  };
  const view = render(
    <MemoryRouter initialEntries={[address]}>
      <App />
      <Where />
    </MemoryRouter>,
  );
  return { ...view, user: userEvent.setup(), fetch, address: () => where };
}
