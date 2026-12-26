/** Decides whether an event is a normal singles bracket that should count towards the ratings. */

// Not one against one.
const TEAMS = /\b(doubles?|dubs|teams?|crews?|2\s?v\s?2|2\s?vs\s?2|2on2|3\s?v\s?3|3on3|4\s?v\s?4|5\s?v\s?5|duos?|dobles|equipos?|parejas|tag\s?team|co-?op|free\s?for\s?all|ffa)\b|チーム|ダブルス|団体|タッグ|2人/i;

// One against one, but under rules that say little about normal strength, or a bracket for eliminated players.
const SIDE =
  /\b(squad\s?strike|squad|ladders?|side\s?(event|bracket)|low\s?tiers?|mid\s?tiers?|bottom\s?tiers?|one\s?stock|1\s?stock|two\s?stock|items?|random|iron\s?m[ae]n|ama(?:teu|tue|tuer|teru)rs?|ammys?|rookies?|elementary|(?:middle|junior)\s?school|redemption|redemptions|consolation|losers?\s+bracket\s+side|b\s?bracket|c\s?bracket|novice|novatos?|arcadian|newcomers?|beginners?|newbies?|casuals?|friendl(?:y|ies)|spectators?|handicap|old\s?school|smashdown|smash\s?down|mystery|stamina|turbo|hyper|giga|tiny|3ds|for\s?glory|money\s?match(?:es)?|high\s?rollers?|draft|secondar(?:y|ies)|low-?tier|mii|amiibo|cpu|volleyball|home-?run|target\s?(?:test|smash)|multi-?man|waitlist|venue|staff|sellers?|vendors?|artists?|cosplay|project\s?m|project\+|rivals|brawl|smash\s?4|wii\s?u|hdr|akaneia|20xx|ultimate\s?tennis)\b|クラス|初心者|交流|サブ|ランダム/i;

const LOWER_CLASS = /\b[b-f][\s-]?class\b/i;

const looksLike = (name: string) => name.normalize('NFKC').replace(/[-_]+/g, ' ');

export function isRankedSingles(eventName: string): boolean {
  const name = looksLike(eventName);
  return !TEAMS.test(name) && !SIDE.test(name) && !LOWER_CLASS.test(name);
}
