import fs from 'node:fs';
import path from 'node:path';
import { SITE_NAME } from '../src/shared.ts';

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Writes a copy of the app for every address on the site. GitHub Pages answers /ultimate/player/lancero with
 * ultimate/player/lancero.html if it exists, and with a "not found" status and 404.html if it doesn't.
 * Returns how many addresses it covered.
 */
export function writePages(outDir: string, dataDir: string): number {
  const app = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  const plain = `<title>${SITE_NAME}</title>`;
  if (!app.includes(plain)) throw new Error(`index.html has no ${plain} to fill in`);
  fs.writeFileSync(path.join(outDir, '404.html'), app);

  let count = 0;
  const write = (address: string, title: string) => {
    const full = escape(`${title} · ${SITE_NAME}`);
    // A function, so a tag containing $& is not read as a replacement pattern
    const page = app.replace(plain, () => `<title>${full}</title>\n    <meta property="og:title" content="${full}" />`);
    fs.writeFileSync(path.join(outDir, `${address}.html`), page);
    count++;
  };
  write('method', 'How it works');
  for (const [game, name] of [['melee', 'Melee'], ['ultimate', 'Ultimate']] as const) {
    write(game, `${name} rankings`);
    const file = path.join(dataDir, game, 'rankings.json');
    if (!fs.existsSync(file)) continue; // built before any results were downloaded
    const { players } = JSON.parse(fs.readFileSync(file, 'utf8')) as { players: [id: string | number, tag: string][] };
    fs.mkdirSync(path.join(outDir, game, 'player'), { recursive: true });
    for (const [id, tag] of players) {
      if (!/^[\w-]+$/.test(String(id))) throw new Error(`Player id ${id} can't be used as a file name`);
      write(`${game}/player/${id}`, tag);
    }
  }
  return count;
}
