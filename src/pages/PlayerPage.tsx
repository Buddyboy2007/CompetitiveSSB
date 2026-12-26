import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { countryName, stateName } from '../../pipeline/lib/countries.ts';
import { Change } from '../components/Change.tsx';
import { CharacterCard, ROLES } from '../components/Character.tsx';
import { Flag } from '../components/Flag.tsx';
import { Failed, Loading } from '../components/Status.tsx';
import { usePlayers, type Player } from '../data.ts';
import { formatNumber, formatRating, formatRecord, formatWinRate } from '../format.ts';
import { useResults } from '../results.ts';
import { standings } from '../standings.ts';
import { SITE_NAME, type EventRow, type GameId, type ShardFile } from '../shared.ts';
import { CompareTab } from './player/CompareTab.tsx';
import { EventsTab } from './player/EventsTab.tsx';
import { OverviewTab } from './player/OverviewTab.tsx';
import { SetsTab } from './player/SetsTab.tsx';

export interface TabProps {
  game: GameId;
  player: Player;
  players: Player[];
  shard: ShardFile;
  events: EventRow[];
}

const TABS = [
  { id: 'overview', label: 'Overview', view: OverviewTab },
  { id: 'events', label: 'Tournaments', view: EventsTab },
  { id: 'sets', label: 'Sets', view: SetsTab },
  { id: 'compare', label: 'Compare', view: CompareTab },
] as const;

export function PlayerPage({ game }: { game: GameId }) {
  const id = useParams().id ?? '';
  const [params] = useSearchParams();
  const players = usePlayers(game);
  const player = players.data?.find((p) => p.id === id) ?? null;
  const results = useResults(game, player);
  const ranks = useMemo(() => (player && players.data ? standings(player, players.data) : []), [player, players.data]);

  if (players.failed) return <Failed what="this player" source={players} />;
  if (!players.data) return <Loading what="player" />;
  if (!player)
    return (
      <div className="notice">
        <title>{`Player not found · ${SITE_NAME}`}</title>
        <h1>No such player</h1>
        <p>They may not have played enough tournaments to be rated yet.</p>
        <Link className="button" to={`/${game}`}>
          Back to the rankings
        </Link>
      </div>
    );

  const given = player.addedByHand;
  const tabs = given ? TABS.filter((t) => t.id !== 'sets') : TABS; // given tournaments come without sets
  const tab = tabs.find((t) => t.id === params.get('tab')) ?? TABS[0];
  const from = [player.state && stateName(player.state), player.country && countryName(player.country)].filter(Boolean).join(', ');

  return (
    <article className="player">
      <title>{`${player.tag} · ${SITE_NAME}`}</title>
      <Link className="back" to={`/${game}`}>
        ← Rankings
      </Link>
      <header className="player-head">
        <div>
          <h1>{player.tag}</h1>
          <p className="from">
            {player.country && <Flag country={player.country} />} {from}
            {!player.active && <span className="badge quiet">Inactive</span>}
          </p>
          {player.characters.length > 0 && (
            <ul className="characters" aria-label="Characters">
              {player.characters.map((name, i) => (
                <CharacterCard key={name} name={name} role={ROLES[i]!} />
              ))}
            </ul>
          )}
        </div>
        <div className="score">
          <p className="score-value">{formatRating(player)}</p>
          <p className="muted">
            {player.margin !== null ? (
              `likely between ${player.rating - player.margin} and ${player.rating + player.margin}`
            ) : (
              <Link to="/method#set-ratings">How this rating works</Link>
            )}
          </p>
          {player.change !== null && (
            <p>
              <Change value={player.change} /> <span className="muted">in 3 months</span>
            </p>
          )}
        </div>
      </header>

      {ranks.length > 0 && (
        <dl className="ranks">
          {ranks.map((r) => (
            <div key={r.label}>
              <dt>{r.label}</dt>
              <dd>
                <Link to={`/${game}${r.query && `?${r.query}`}`}>#{formatNumber(r.rank)}</Link> <span className="muted">of {formatNumber(r.of)}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {given?.note && <p className="note">{given.note}</p>}
      {given && !given.tournaments.length ? (
        <section>
          {player.wins !== null && (
            <dl className="stats">
              <div>
                <dt>Sets won and lost</dt>
                <dd>{formatRecord(player)}</dd>
              </div>
              <div>
                <dt>Win rate</dt>
                <dd>{formatWinRate(player)}</dd>
              </div>
            </dl>
          )}
          <p className="muted">No tournament results for {player.tag} on this site yet.</p>
        </section>
      ) : (
        <>
          <nav className="tabs" aria-label={`${player.tag} sections`}>
            {tabs.map((t) => (
              <Link key={t.id} to={t.id === 'overview' ? '?' : `?tab=${t.id}`} replace preventScrollReset aria-current={t === tab ? 'page' : undefined}>
                {t.label}
              </Link>
            ))}
          </nav>
          {results.failed ? (
            <Failed what="this player’s results" source={results} />
          ) : !results.data ? (
            <Loading what="results" />
          ) : (
            <tab.view key={player.id} game={game} player={player} players={players.data} shard={results.data.shard} events={results.data.events} />
          )}
        </>
      )}
    </article>
  );
}
