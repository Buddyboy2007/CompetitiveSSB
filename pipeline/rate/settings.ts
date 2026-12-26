import type { Settings } from './glicko2.ts';

/** Chosen with calibrate.ts: these predicted later sets best among the settings compared. */
export const RATING_SETTINGS: Settings = {
  tau: 0.5,
  driftPerMonth: 35,
  initial: { rating: 1500, rd: 550, volatility: 0.06 },
};

/** Ranked events a player needs before they are listed. */
export const MIN_EVENTS = 3;
/** Players whose rating is still this uncertain are not listed yet. */
export const MAX_RD = 120;
/** Past ratings less certain than this are left out: after one good event they can read 5000. */
export const SETTLED_RD = 150;
/** Active means a ranked event in this many days before the newest results. */
export const ACTIVE_DAYS = 183;
export const CHANGE_DAYS = 91;
/** Players kept for each half-year season, and events needed within it. */
export const SEASON_SIZE = 250;
export const SEASON_MIN_EVENTS = 3;
