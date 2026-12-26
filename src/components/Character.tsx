import { characterSlug } from '../shared.ts';

const bySlug = (files: Record<string, string>) =>
  new Map(Object.entries(files).map(([file, url]) => [file.slice(file.lastIndexOf('/') + 1, file.lastIndexOf('.')), url]));
const icons = bySlug(import.meta.glob<string>('../assets/icons/*.webp', { query: '?url', import: 'default', eager: true }));
const portraits = bySlug(import.meta.glob<string>('../assets/portraits/*.webp', { query: '?url', import: 'default', eager: true }));

export const ROLES = ['Main', 'Secondary', 'Tertiary'] as const;

function CharacterIcon({ name, named = false }: { name: string; named?: boolean }) {
  const url = icons.get(characterSlug(name));
  return (
    <>
      {url && <img className="character-icon" src={url} alt={named ? '' : name} title={name} width={28} height={28} loading="lazy" />}
      {(named || !url) && <span className="character-name">{name}</span>}
    </>
  );
}

/** A player's main by name, then the icons of their secondary and tertiary. */
export function CharacterIcons({ names }: { names: string[] }) {
  const [main, ...others] = names;
  if (!main) return <span className="muted">–</span>;
  return (
    <span className="character-icons">
      <CharacterIcon name={main} named />
      {others.map((name) => (
        <CharacterIcon key={name} name={name} />
      ))}
    </span>
  );
}

export function CharacterCard({ name, role }: { name: string; role: (typeof ROLES)[number] }) {
  const slug = characterSlug(name);
  const portrait = portraits.get(slug);
  const image = portrait ?? icons.get(slug);
  return (
    <li className={`character-card ${role === 'Main' ? 'is-main' : ''}`}>
      {image && <img className={portrait ? 'portrait' : 'portrait is-icon'} src={image} alt="" />}
      <span>
        <span className="muted">{role}</span>
        <strong>{name}</strong>
      </span>
    </li>
  );
}
