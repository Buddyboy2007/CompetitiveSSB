import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { countryName, REGIONS, stateName } from '../../pipeline/lib/countries.ts';
import { Change } from '../components/Change.tsx';
import { CharacterIcons } from '../components/Character.tsx';
import { Flag } from '../components/Flag.tsx';
import { RecordBar } from '../components/RecordBar.tsx';
import { Select, type Option } from '../components/Select.tsx';
import { Failed, Loading } from '../components/Status.tsx';
import { useData, usePlayers, type Player } from '../data.ts';
import { changeFilter, isFiltered, matchesTag, rankPlayers, readFilters, type Filters } from '../filters.ts';
import { formatDate, formatNumber, formatRating } from '../format.ts';
import { SITE_NAME, type GameId, type SeasonFile, type SiteIndex } from '../shared.ts';

const PAGE_SIZE = 100;
const GAME_TITLE = { melee: 'Melee', ultimate: 'Ultimate' } as const;

const choices = (all: string, values: Iterable<string | null>, label: (value: string) => string): Option[] => [
  { value: '', label: all },
  ...[...new Set(values)].filter((v) => v !== null).map((value) => ({ value, label: label(value) })).sort((a, b) => a.label.localeCompare(b.label)),
];

export function RankingsPage({ game }: { game: GameId }) {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const index = useData<SiteIndex>('index.json');
  const current = usePlayers(game);
  const season = useData<SeasonFile>(filters.season ? `${game}/seasons/${filters.season.replace(' ', '-')}.json` : null);
  const [shown, setShown] = useState({ key: '', count: PAGE_SIZE });
  const key = params.toString();
  const count = shown.key === key ? shown.count : PAGE_SIZE;
  const info = index.data?.games[game];
  const title = `${GAME_TITLE[game]} rankings`;

  const change = (name: keyof Filters) => (value: string) => setParams((p) => changeFilter(p, name, value), { replace: true });

  const all = current.data;
  const players = useMemo<Player[] | null>(() => {
    if (!filters.season || !all) return all;
    if (!season.data) return null;
    const byId = new Map(all.map((p) => [p.id, p]));
    return season.data.players.flatMap(([id, rating, wins, losses]) => {
      const player = byId.get(id);
      return player ? [{ ...player, rating, wins, losses, margin: null, change: null }] : [];
    });
  }, [all, season.data, filters.season]);

  const rows = players ? rankPlayers(players, filters) : [];
  const visible = rows.slice(0, count);
  const elsewhere = rows.length === 0 && filters.search && all ? all.filter((p) => matchesTag(p, filters.search)).length : 0;

  const pool = all ?? [];
  const inRegion = filters.region ? pool.filter((p) => p.region === filters.region) : pool;
  const lists = {
    region: choices('All regions', REGIONS, (v) => v),
    country: choices('All countries', inRegion.map((p) => p.country), countryName),
    state: choices('All states', pool.filter((p) => p.country === 'US').map((p) => p.state), stateName),
    character: choices('All characters', pool.flatMap((p) => p.characters), (v) => v),
    role: [{ value: '', label: 'Any choice' }, { value: 'main', label: 'Main' }],
    status: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'Everyone' }],
    season: [{ value: '', label: 'Now' }, ...(info?.seasons ?? []).map((s) => ({ value: s, label: s.replace('H1', 'Jan–Jun').replace('H2', 'Jul–Dec') }))],
  };

  const failed = current.failed ? current : season.failed ? season : null;

  return (
    <>
      <title>{`${title} · ${SITE_NAME}`}</title>
      <header className="page-head">
        <h1>{title}</h1>
        {info && (
          <p className="lede">
            {formatNumber(info.ranked)} players rated from {formatNumber(info.events)} offline tournaments. Results through{' '}
            <strong>{formatDate(info.through)}</strong>.
          </p>
        )}
        {game === 'melee' && info && info.through < '2025' && (
          <p className="aside">The open Melee archive stops in June 2024, so this is how things stood then, not today.</p>
        )}
      </header>

      <form className="filters" role="search" aria-label="Filter players" onSubmit={(e) => e.preventDefault()}>
        <div className="field field-search">
          <label htmlFor="player-search">Player</label>
          <input id="player-search" type="search" placeholder="Search by tag" autoComplete="off" value={filters.search} onChange={(e) => change('search')(e.target.value)} />
        </div>
        <Select label="Region" value={filters.region} options={lists.region} disabled={!all} onChange={change('region')} />
        <Select label="Country" value={filters.country} options={lists.country} disabled={!all} onChange={change('country')} />
        {filters.country === 'US' && <Select label="State" value={filters.state} options={lists.state} disabled={!all} onChange={change('state')} />}
        <Select label="Character" value={filters.character} options={lists.character} disabled={!all} onChange={change('character')} />
        {filters.character && <Select label="Played as" value={filters.role} options={lists.role} disabled={!all} onChange={change('role')} />}
        <Select label="Status" value={filters.season ? 'all' : filters.status} options={lists.status} disabled={!all || Boolean(filters.season)} onChange={change('status')} />
        <Select label="When" value={filters.season} options={lists.season} disabled={!info} onChange={change('season')} />
        {isFiltered(filters) && (
          <button type="button" className="button quiet" onClick={() => setParams({}, { replace: true })}>
            Clear filters
          </button>
        )}
      </form>

      {failed ? (
        <Failed what="the rankings" source={failed} />
      ) : !players ? (
        <Loading what="rankings" />
      ) : rows.length === 0 ? (
        <div className="notice" role="status">
          <p>{elsewhere ? `No match with these filters, but ${elsewhere === 1 ? '1 player' : `${formatNumber(elsewhere)} players`} outside them ${elsewhere === 1 ? 'matches' : 'match'} “${filters.search}”.` : 'No players match these filters.'}</p>
          {elsewhere > 0 && (
            <button type="button" className="button" onClick={() => setParams({ q: filters.search, status: 'all' }, { replace: true })}>
              Search everyone
            </button>
          )}
        </div>
      ) : (
        <>
          <table className={`rankings ${filters.season ? 'is-season' : ''}`}>
            <caption className="visually-hidden">
              {title}, {formatNumber(rows.length)} players
            </caption>
            <thead>
              <tr>
                <th scope="col" className="num">#</th>
                <th scope="col">Player</th>
                <th scope="col">Characters</th>
                <th scope="col">Record</th>
                <th scope="col" className="num">Rating</th>
                {!filters.season && <th scope="col" className="num">3 months</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map(({ rank, player: p }) => (
                <tr key={p.id}>
                  <td className="num rank">{rank}</td>
                  <td className="col-player">
                    <Flag country={p.country} />
                    <span className="who">
                      <Link to={`/${game}/player/${encodeURIComponent(p.id)}`}>{p.tag}</Link>
                      {!p.active && !filters.season && <span className="badge quiet">Inactive</span>}
                    </span>
                  </td>
                  <td className="col-characters">
                    <CharacterIcons names={p.characters} />
                  </td>
                  <td className="col-record">
                    <RecordBar wins={p.wins} losses={p.losses} />
                  </td>
                  <td className="num rating">
                    {formatRating(p)}
                    {p.margin !== null && <small>±{p.margin}</small>}
                  </td>
                  {!filters.season && (
                    <td className="num col-change">
                      <Change value={p.change} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="count" role="status">
            Showing {formatNumber(visible.length)} of {formatNumber(rows.length)}
          </p>
          {visible.length < rows.length && (
            <button type="button" className="button more" onClick={() => setShown({ key, count: count + PAGE_SIZE })}>
              Show {Math.min(PAGE_SIZE, rows.length - visible.length)} more
            </button>
          )}
        </>
      )}
    </>
  );
}
