# CompetitiveSSB

Player rankings for Super Smash Bros. Melee and Ultimate, worked out from tournament results.

## Run it

Needs Node 24 or newer, and git.

```bash
npm install
npm run refresh   # downloads results and calculates ratings
npm run dev       # http://localhost:5180
```

The first refresh downloads about 1.5 GB and takes a couple of minutes. Later ones only fetch what changed. If the site is open while you refresh, it reloads by itself.

| Command | What it does |
| --- | --- |
| `npm run refresh` | Fetch, then rate, both games |
| `npm run fetch` | Only download new results into `data/` |
| `npm run rate` | Only recalculate ratings into `public/data/` |
| `npm test` | Rating, data and page tests |
| `npm run build` | Production build in `dist/` |

Add `-- melee` or `-- ultimate` to `fetch`, `rate` or `refresh` for one game.

## Add a player by hand

Edit `config/added-by-hand.json`, then run `npm run rate -- ultimate` (or `-- melee`). These players are ranked by the rating you type, show no ± next to their rating, and never change anyone else's rating. Leave out `wins`, `losses` or `note` if you don't have them, and set `country` to `null` if you don't know it. Use `ratingUnder: 1000` to show `<1000`, or `ratingOver: 3000` to show `3000+`.

`tournaments` gives the player a rating graph. These are made up, listed oldest first, and the last one's rating has to match the player's. They never count as real tournaments, and the "How it works" page says they are made up.

## Bring Melee up to date

The open Melee archive stops in June 2024. Newer results need a personal start.gg token:

1. Create one at <https://start.gg/admin/profile/developer>. It lasts a year.
2. Copy `.env.example` to `.env` and paste the token after `STARTGG_TOKEN=`. Git ignores `.env`.
3. Run `npm run refresh -- melee`.

This part has only been tested against made-up responses, not the live service.

## How ratings work

Glicko-2, with each tournament counted as one rating period. Only in-person singles brackets with 64 or more entrants count. The site's "How it works" page explains the rest, and `pipeline/rate/settings.ts` holds the numbers. `node pipeline/rate/calibrate.ts ultimate` shows how well different settings predict results.

## Where things are

- `pipeline/fetch/` downloads results, `pipeline/rate/` turns them into ratings, `src/` is the site. Each can change without the others.
- `config/added-by-hand.json` lists the players added by hand.

## Data and images

- Ultimate: [smash_database](https://github.com/tosakazu/smash_database), a mirror of start.gg results. The data falls under [start.gg's terms](https://www.start.gg/about/apitos).
- Melee: [The Player Database](https://github.com/smashdata/ThePlayerDatabase) by smashdata.gg. It has no stated licence.
- Character images belong to Nintendo and the other rights holders. This is a fan project with no connection to them or to start.gg.

## Publish on GitHub Pages

`.github/workflows/publish.yml` refreshes the data and publishes on every push to `main` and every Monday. In the repository settings, set Pages to deploy from GitHub Actions. To include newer Melee results, add `STARTGG_TOKEN` as a repository secret.
