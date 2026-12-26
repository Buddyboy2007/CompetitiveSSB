import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Flag } from '../../components/Flag.tsx';
import { RatingChart } from '../../components/RatingChart.tsx';
import { Failed, Loading } from '../../components/Status.tsx';
import { matchesTag } from '../../filters.ts';
import { formatNumber, formatRating, formatRecord, formatWinRate } from '../../format.ts';
import { useResults } from '../../results.ts';
import type { TabProps } from '../PlayerPage.tsx';
import { historyOf, SetTable } from './parts.tsx';

export function CompareTab({ game, player, players, shard, events }: TabProps) {
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const rival = players.find((p) => p.id === params.get('with') && p.id !== player.id) ?? null;
  const theirs = useResults(game, rival);
  const matches = search.trim() ? players.filter((p) => p.id !== player.id && matchesTag(p, search)).slice(0, 8) : [];
  const mine = shard.players[player.id];
  const other = rival ? theirs.data?.shard.players[rival.id] : undefined;
  const met = rival ? (mine?.sets.filter((s) => s[1] === rival.id) ?? []) : [];
  const won = met.filter((s) => s[3] === 1).length;

  const facts = rival && [
    { label: 'Rating', values: [player, rival].map(formatRating) },
    { label: 'Sets won and lost', values: [player, rival].map(formatRecord) },
    { label: 'Win rate', values: [player, rival].map(formatWinRate) },
    { label: 'Tournaments', values: [player, rival].map((p) => (p.events === null ? '–' : formatNumber(p.events))) },
    { label: 'Characters', values: [player, rival].map((p) => p.characters.join(', ') || '–') },
  ];

  return (
    <section>
      <div className="filters">
        <div className="field field-search">
          <label htmlFor="rival-search">Compare {player.tag} with</label>
          <input id="rival-search" type="search" placeholder="Search by tag" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      {search.trim() && (
        <ul className="matches" aria-label="Matching players">
          {matches.map((p) => (
            <li key={p.id}>
              <Link to={`?tab=compare&with=${encodeURIComponent(p.id)}`} replace onClick={() => setSearch('')}>
                <Flag country={p.country} /> {p.tag} <span className="muted">{formatRating(p)}</span>
              </Link>
            </li>
          ))}
          {!matches.length && <li className="muted">No rated player has that tag.</li>}
        </ul>
      )}

      {rival && facts ? (
        <>
          <p className="versus">
            {met.length ? (
              <>
                {player.tag} <strong>{won}</strong> – <strong>{met.length - won}</strong> {rival.tag}
              </>
            ) : (
              `${player.tag} and ${rival.tag} haven’t met at a tournament counted here.`
            )}
          </p>
          <table className="list compare" aria-label={`${player.tag} and ${rival.tag} compared`}>
            <thead>
              <tr>
                <td />
                <th scope="col">{player.tag}</th>
                <th scope="col">
                  <Link to={`/${game}/player/${encodeURIComponent(rival.id)}`}>{rival.tag}</Link>
                </th>
              </tr>
            </thead>
            <tbody>
              {facts.map((f) => (
                <tr key={f.label}>
                  <th scope="row">{f.label}</th>
                  {f.values.map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {theirs.failed ? (
            <Failed what={`${rival.tag}’s history`} source={theirs} />
          ) : mine && other && theirs.data ? (
            <>
              <h2>Rating history</h2>
              <RatingChart series={[{ name: player.tag, points: historyOf(mine, events) }, { name: rival.tag, points: historyOf(other, theirs.data.events) }]} />
            </>
          ) : rival.addedByHand ? (
            <p className="muted">{rival.tag} has no tournament results here, so there is no history to draw.</p>
          ) : (
            <Loading what={`${rival.tag}’s history`} />
          )}
          {met.length > 0 && (
            <>
              <h2>Every set between them</h2>
              <SetTable rows={met} events={events} label="Sets between them" opponent={() => rival.tag} />
            </>
          )}
        </>
      ) : (
        !search && <p className="muted">Pick another player to see their record against each other and both rating histories.</p>
      )}
    </section>
  );
}
