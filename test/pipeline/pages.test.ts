import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { writePages } from '../../pipeline/pages.ts';

let root: string, out: string, data: string;
const app = '<head><title>CompetitiveSSB</title></head><body><script src="/x/app.js"></script></body>';
const read = (file: string) => fs.readFileSync(path.join(out, file), 'utf8');
const players = (game: string, list: unknown[]) => {
  fs.mkdirSync(path.join(data, game), { recursive: true });
  fs.writeFileSync(path.join(data, game, 'rankings.json'), JSON.stringify({ players: list }));
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
  [out, data] = [path.join(root, 'dist'), path.join(root, 'data')];
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'index.html'), app);
});
afterEach(() => fs.rmSync(root, { recursive: true }));

it('gives every ranking, player and the method page a file, so a direct link is found', () => {
  players('melee', [[7, 'Zain']]);
  players('ultimate', [[41259, 'MkLeo'], ['william-max', 'William/Max']]);
  expect(writePages(out, data)).toBe(6);
  for (const file of ['method.html', 'melee.html', 'ultimate.html', 'melee/player/7.html', 'ultimate/player/41259.html', 'ultimate/player/william-max.html'])
    expect(read(file), file).toContain('<script src="/x/app.js">');
  expect(read('ultimate/player/41259.html')).toContain('<title>MkLeo · CompetitiveSSB</title>');
  expect(read('melee.html')).toContain('<meta property="og:title" content="Melee rankings · CompetitiveSSB" />');
  expect(read('404.html')).toBe(app);
});

it('keeps markup and replacement patterns in a tag as plain text', () => {
  players('ultimate', [[1, '</title><script>"$&"']]);
  writePages(out, data);
  expect(read('ultimate/player/1.html')).toContain('<title>&lt;/title&gt;&lt;script&gt;&quot;$&amp;&quot; · CompetitiveSSB</title>');
});

it('still builds before any results are downloaded', () => {
  expect(writePages(out, data)).toBe(3);
  expect(fs.existsSync(path.join(out, 'ultimate'))).toBe(false);
});

it('refuses an id that would land outside the player folder, or an app page without its title', () => {
  players('melee', [['../../index', 'x']]);
  expect(() => writePages(out, data)).toThrow("can't be used as a file name");
  fs.writeFileSync(path.join(out, 'index.html'), '<head></head>');
  expect(() => writePages(out, data)).toThrow('to fill in');
});
