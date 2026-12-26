import { useData } from '../data.ts';
import { formatDate, formatNumber } from '../format.ts';
import { SITE_NAME, type SiteIndex } from '../shared.ts';

export function MethodPage() {
  const { data } = useData<SiteIndex>('index.json');
  const games = data ? [data.games.ultimate, data.games.melee].filter(Boolean) : [];
  return (
    <article className="prose">
      <title>{`How it works · ${SITE_NAME}`}</title>
      <h1>How it works</h1>
      <p className="lede">Ratings come from who beat whom at offline singles tournaments. Nobody votes, and placings alone don’t count. A few ratings are <a href="#set-ratings">set by this site</a> instead.</p>

      <h2>Which tournaments count</h2>
      <p>
        In-person, one-on-one tournaments with at least 64 entrants. Doubles, crew battles, side events with special rules, and brackets limited to newer players are left
        out. So are disqualifications.
      </p>

      <h2>How ratings move</h2>
      <p>
        Ratings use Glicko-2, a published system also used in chess. Everyone starts at 1500. Beating someone stronger than you earns more than beating someone weaker, and
        losing to someone weaker costs more. All sets at one tournament are counted together, against the ratings players arrived with.
      </p>
      <p>
        Each rating has a likely range, shown as ±. The player’s true level is inside it about 95% of the time. It narrows as someone plays and widens while they are away, so
        two players whose ranges overlap are hard to separate.
      </p>
      {games.length > 0 && (
        <p>
          The settings were chosen by testing how well they predicted later results. The higher-rated player won{' '}
          {games.map((g) => `${Math.round(g.accuracy * 100)}% of ${g.id === 'melee' ? 'Melee' : 'Ultimate'} sets`).join(' and ')} in that test.
        </p>
      )}

      <h2>Who is listed</h2>
      <ul>
        <li>Players appear after three counted tournaments, once their rating is reasonably settled.</li>
        <li>Active means at least one counted tournament in the six months before the newest results.</li>
        <li>The three-month figure compares a rating with where it stood 91 days earlier.</li>
        <li>Half-year rankings show ratings as they stood at the end of that half-year, for players with three tournaments in it.</li>
        <li>A dash in place of a past rating means it hadn’t settled yet. Those are left out of rating histories and best wins.</li>
        <li>Main, secondary and tertiary are the characters reported most often over the last two years. Extra characters need at least 8% of the games.</li>
      </ul>

      <h2 id="set-ratings">Ratings set by this site</h2>
      <p>
        A few players are listed without results in the tournament data. Their ratings, tournaments and rating histories are made up by this site, not
        calculated, and they don’t affect anyone else’s. They have no ± next to their rating. “&lt;1000” means somewhere below 1000, and “3000+” means 3000 or higher.
      </p>

      <h2>Where the results come from</h2>
      <p>
        Ultimate results were entered on <a href="https://www.start.gg">start.gg</a> by tournament organisers and are read from the public{' '}
        <a href="https://github.com/tosakazu/smash_database">smash_database</a> mirror. Melee results come from{' '}
        <a href="https://github.com/smashdata/ThePlayerDatabase">The Player Database</a>, the open archive behind smashdata.gg, which stops in June 2024 and has only the
        largest events for 2018 and 2019.
      </p>
      {games.map((g) => (
        <table key={g.id} className="list" aria-label={`${g.name}: newest results by region`}>
          <caption>
            {g.name}: {formatNumber(g.events)} tournaments, {formatNumber(g.sets)} sets
          </caption>
          <thead>
            <tr>
              <th scope="col">Region</th>
              <th scope="col">Newest result</th>
            </tr>
          </thead>
          <tbody>
            {g.regions.map(([region, through]) => (
              <tr key={region}>
                <td>{region}</td>
                <td>{formatDate(through)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      <p>Tags, countries and states are the ones players put on their own public start.gg profiles, so some are missing or out of date.</p>
    </article>
  );
}
