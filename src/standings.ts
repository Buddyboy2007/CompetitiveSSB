import { countryName, stateName } from '../pipeline/lib/countries.ts';
import type { Player } from './data.ts';

/** Position among active players, overall and within each group the player belongs to. */
export function standings(player: Player, players: Player[]): { label: string; rank: number; of: number; query: string }[] {
  if (!player.active) return [];
  const active = players.filter((p) => p.active);
  const main = player.characters[0];
  const groups: { label: string; query: string; test: (p: Player) => boolean }[] = [{ label: 'World', query: '', test: () => true }];
  if (player.region) groups.push({ label: player.region, query: `region=${encodeURIComponent(player.region)}`, test: (p) => p.region === player.region });
  if (player.country) groups.push({ label: countryName(player.country), query: `country=${player.country}`, test: (p) => p.country === player.country });
  if (player.state) groups.push({ label: stateName(player.state), query: `country=US&state=${player.state}`, test: (p) => p.state === player.state && p.country === player.country });
  if (main) groups.push({ label: `${main} mains`, query: `character=${encodeURIComponent(main)}&role=main`, test: (p) => p.characters[0] === main });
  return groups.map(({ label, query, test }) => {
    const group = active.filter(test);
    return { label, query, rank: group.indexOf(player) + 1, of: group.length };
  });
}
