import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { STORE_DIR, type GameId } from './config.ts';

/** One normalized results database per game. Every source writes here; the rating step only reads from here. */

export interface SetRow {
  winner: string;
  loser: string;
  winnerScore: number | null;
  loserScore: number | null;
  round: string | null;
}

export interface EntryRow {
  player: string;
  place: number | null;
  seed: number | null;
}

export interface EventRecord {
  id: string;
  tournament: string;
  name: string;
  url: string | null;
  /** Unix seconds */
  start: number;
  country: string | null;
  state: string | null;
  city: string | null;
  entrants: number;
  source: string;
  /** Changes whenever the source's copy of the event changes, so unchanged events can be skipped. */
  revision: string;
  sets: SetRow[];
  entries: EntryRow[];
  /** Games played per character, for each player, when the organiser reported them. */
  characters: { player: string; character: string; games: number }[];
}

export interface PlayerRecord {
  id: string;
  tag: string;
  prefix: string | null;
  country: string | null;
  state: string | null;
}

export class Store {
  readonly db: DatabaseSync;

  constructor(game: GameId, file = path.join(STORE_DIR, `${game}.db`)) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY, tournament TEXT NOT NULL, name TEXT NOT NULL, url TEXT, start INTEGER NOT NULL,
        country TEXT, state TEXT, city TEXT, entrants INTEGER NOT NULL, source TEXT NOT NULL, revision TEXT NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS sets (
        event TEXT NOT NULL, seq INTEGER NOT NULL, winner TEXT NOT NULL, loser TEXT NOT NULL,
        winner_score INTEGER, loser_score INTEGER, round TEXT, PRIMARY KEY (event, seq)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS entries (
        event TEXT NOT NULL, player TEXT NOT NULL, place INTEGER, seed INTEGER, PRIMARY KEY (event, player)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS character_games (
        event TEXT NOT NULL, player TEXT NOT NULL, character TEXT NOT NULL, games INTEGER NOT NULL,
        PRIMARY KEY (event, player, character)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY, tag TEXT NOT NULL, prefix TEXT, country TEXT, state TEXT
      ) WITHOUT ROWID;
    `);
  }

  transaction<T>(run: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = run();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  getMeta(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, value);
  }

  /** Event id → revision for everything a source has already stored. */
  revisions(source: string): Map<string, string> {
    const rows = this.db.prepare('SELECT id, revision FROM events WHERE source = ?').all(source) as {
      id: string;
      revision: string;
    }[];
    return new Map(rows.map((r) => [r.id, r.revision]));
  }

  removeEvent(id: string): void {
    for (const table of ['sets', 'entries', 'character_games'])
      this.db.prepare(`DELETE FROM ${table} WHERE event = ?`).run(id);
    this.db.prepare('DELETE FROM events WHERE id = ?').run(id);
  }

  /** Inserts an event, replacing any earlier copy of it. */
  putEvent(e: EventRecord): void {
    this.removeEvent(e.id);
    this.statement(
      'INSERT INTO events (id, tournament, name, url, start, country, state, city, entrants, source, revision) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    ).run(e.id, e.tournament, e.name, e.url, e.start, e.country, e.state, e.city, e.entrants, e.source, e.revision);
    const set = this.statement(
      'INSERT INTO sets (event, seq, winner, loser, winner_score, loser_score, round) VALUES (?,?,?,?,?,?,?)',
    );
    e.sets.forEach((s, i) => set.run(e.id, i, s.winner, s.loser, s.winnerScore, s.loserScore, s.round));
    const entry = this.statement('INSERT OR REPLACE INTO entries (event, player, place, seed) VALUES (?,?,?,?)');
    for (const x of e.entries) entry.run(e.id, x.player, x.place, x.seed);
    const char = this.statement(
      'INSERT OR REPLACE INTO character_games (event, player, character, games) VALUES (?,?,?,?)',
    );
    for (const c of e.characters) char.run(e.id, c.player, c.character, c.games);
  }

  /** Adds or updates a player. A missing country or state never erases one that is already known. */
  putPlayer(p: PlayerRecord): void {
    this.statement(
      `INSERT INTO players (id, tag, prefix, country, state) VALUES (?,?,?,?,?)
       ON CONFLICT (id) DO UPDATE SET tag = excluded.tag, prefix = excluded.prefix,
         country = COALESCE(excluded.country, country),
         state = CASE WHEN excluded.country IS NULL THEN state ELSE excluded.state END`,
    ).run(p.id, p.tag, p.prefix, p.country, p.state);
  }

  private readonly statements = new Map<string, ReturnType<DatabaseSync['prepare']>>();

  private statement(sql: string) {
    let s = this.statements.get(sql);
    if (!s) this.statements.set(sql, (s = this.db.prepare(sql)));
    return s;
  }

  close(): void {
    this.db.close();
  }
}
