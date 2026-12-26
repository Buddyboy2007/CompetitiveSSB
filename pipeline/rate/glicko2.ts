/**
 * Glicko-2, following Mark Glickman's "Example of the Glicko-2 system" (glicko.net/glicko/glicko2.pdf).
 * One event is one rating period: everybody's sets at an event are judged against the ratings people arrived with.
 */

export interface Rating {
  rating: number;
  /** Rating deviation: the real strength is within about two of these, 95% of the time. */
  rd: number;
  volatility: number;
}

export interface Settings {
  /** How far volatility can move; smaller is steadier. */
  tau: number;
  initial: Rating;
  /** Rating deviation gained per square root of a month without playing. */
  driftPerMonth: number;
}

export interface Result {
  opponent: Rating;
  /** 1 for a win, 0 for a loss */
  score: 0 | 1;
}

const SCALE = 173.7178;
const BASE = 1500;
const EPSILON = 1e-6;
const MONTH = 30 * 86_400;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));

/** Chance that `a` beats `b`, allowing for how uncertain both ratings are. */
export function expectedScore(a: Rating, b: Rating): number {
  const phi = Math.hypot(a.rd, b.rd) / SCALE;
  return 1 / (1 + Math.exp((-g(phi) * (a.rating - b.rating)) / SCALE));
}

/** Time away makes a rating less certain, but never less certain than a newcomer's. */
export function afterBreak(player: Rating, seconds: number, settings: Settings): Rating {
  const months = Math.max(0, seconds) / MONTH;
  const rd = Math.min(settings.initial.rd, Math.sqrt(player.rd ** 2 + settings.driftPerMonth ** 2 * months));
  return { ...player, rd };
}

/** Ratings after one event. */
export function update(player: Rating, results: Result[], settings: Settings): Rating {
  if (!results.length) return player;
  const mu = (player.rating - BASE) / SCALE;
  const phi = player.rd / SCALE;

  let inverseV = 0;
  let sum = 0;
  for (const { opponent, score } of results) {
    const weight = g(opponent.rd / SCALE);
    const expected = 1 / (1 + Math.exp(-weight * (mu - (opponent.rating - BASE) / SCALE)));
    inverseV += weight * weight * expected * (1 - expected);
    sum += weight * (score - expected);
  }
  const v = 1 / inverseV;
  const delta = v * sum;

  const volatility = newVolatility(player.volatility, delta, phi, v, settings.tau);
  const phiStar = Math.hypot(phi, volatility);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + inverseV);
  return {
    rating: BASE + SCALE * (mu + newPhi * newPhi * sum),
    rd: Math.min(settings.initial.rd, newPhi * SCALE),
    volatility,
  };
}

/** Step 5 of the paper: the Illinois variant of regula falsi. */
function newVolatility(sigma: number, delta: number, phi: number, v: number, tau: number): number {
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d * d) - (x - a) / (tau * tau);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * tau) < 0) k++;
    B = a - k * tau;
  }
  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > EPSILON) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else fA /= 2;
    B = C;
    fB = fC;
  }
  return Math.exp(A / 2);
}
