import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { serveData } from '../../pipeline/serve.ts';

let base = '';
let server: http.Server;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'competitive-ssb-'));
const data = path.join(root, 'data');

beforeAll(async () => {
  fs.mkdirSync(path.join(data, 'melee'), { recursive: true });
  fs.writeFileSync(path.join(data, 'melee', '1.json'), '{"n":1}');
  fs.writeFileSync(path.join(root, 'secret.json'), '{}');
  server = http.createServer(serveData(data)).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  fs.rmSync(root, { recursive: true });
});

it('keeps serving a file after its folder has been swapped for a new one', async () => {
  expect(await (await fetch(`${base}/melee/1.json`)).json()).toEqual({ n: 1 });
  fs.mkdirSync(path.join(data, 'melee.next'));
  fs.writeFileSync(path.join(data, 'melee.next', '1.json'), '{"n":2}');
  fs.rmSync(path.join(data, 'melee'), { recursive: true });
  fs.renameSync(path.join(data, 'melee.next'), path.join(data, 'melee'));
  expect(await (await fetch(`${base}/melee/1.json?v=2`)).json()).toEqual({ n: 2 });
});

it('answers 404 for anything missing, malformed or outside the data folder', async () => {
  for (const address of ['/melee/9.json', '/melee', '/', '/%', '/..%2fsecret.json']) expect((await fetch(base + address)).status, address).toBe(404);
});
