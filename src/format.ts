import type { HandEntry } from './shared.ts';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const whole = new Intl.NumberFormat('en-US');

export const formatNumber = (n: number) => whole.format(n);
/** Accepts Unix seconds or an ISO date. */
export const formatDate = (value: number | string) => day.format(typeof value === 'number' ? value * 1000 : new Date(value));

interface SetRecord {
  wins: number | null;
  losses: number | null;
}
/** "518–28", or a dash when the record isn't known. */
export const formatRecord = ({ wins, losses }: SetRecord) => (wins === null || losses === null ? '–' : `${whole.format(wins)}–${whole.format(losses)}`);
export const formatWinRate = ({ wins, losses }: SetRecord) => (wins === null || losses === null || !(wins + losses) ? '–' : `${((100 * wins) / (wins + losses)).toFixed(1)}%`);
/** The rating, or "<1000" or "3000+" when only a limit is known. */
export function formatRating({ rating, addedByHand }: { rating: number; addedByHand: HandEntry | null }): string {
  if (addedByHand?.limit === 'under') return `<${rating}`;
  return addedByHand?.limit === 'over' ? `${rating}+` : String(rating);
}
/** Win rate as a whole percentage. Only a perfect record says 100%, and only a winless one 0%. */
export function formatShare(wins: number, losses: number): string {
  const share = Math.round((100 * wins) / (wins + losses));
  return `${Math.min(losses ? 99 : 100, Math.max(wins ? 1 : 0, share))}%`;
}

export function formatPlace(place: number): string {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th');
  return `${place}${suffix}`;
}
