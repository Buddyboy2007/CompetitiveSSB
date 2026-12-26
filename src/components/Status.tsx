import type { Loaded } from '../data.ts';

export function Loading({ what }: { what: string }) {
  return (
    <p className="notice" role="status">
      Loading {what}…
    </p>
  );
}

export function Failed({ what, source }: { what: string; source: Pick<Loaded<unknown>, 'retry'> }) {
  return (
    <div className="notice" role="alert">
      <p>Couldn’t load {what}. Check your connection and try again.</p>
      <button type="button" className="button" onClick={source.retry}>
        Try again
      </button>
    </div>
  );
}
