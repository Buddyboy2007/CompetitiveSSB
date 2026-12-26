import { countryName } from '../../pipeline/lib/countries.ts';

const files = import.meta.glob<string>('/node_modules/flag-icons/flags/4x3/*.svg', { query: '?url', import: 'default', eager: true });
const urls = new Map(Object.entries(files).map(([file, url]) => [file.slice(file.lastIndexOf('/') + 1, -4).toUpperCase(), url]));

/** Takes up the same room when the country is unknown, so tags stay lined up. */
export function Flag({ country }: { country: string | null }) {
  const url = country ? urls.get(country) : undefined;
  if (!country || !url) return <span className="flag flag-none" aria-hidden="true" />;
  return <img className="flag" src={url} alt={countryName(country)} title={countryName(country)} width={20} height={15} loading="lazy" />;
}
