import { spawn } from 'node:child_process';

/** Runs git and returns stdout as a string. */
export function git(cwd: string, args: string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let err = '';
    child.stdout.on('data', (d: Buffer) => out.push(d));
    child.stderr.on('data', (d: Buffer) => (err += d));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(out).toString('utf8')) : reject(new Error(`git ${args.find((a) => /^[a-z-]+$/.test(a) && a !== '-c')} failed: ${err.trim()}`)),
    );
    child.stdin.on('error', () => {}); // git exiting early surfaces through its exit code
    child.stdin.end(input ?? '');
  });
}

export interface Blob {
  oid: string;
  /** null when the object is not in the local cache */
  data: Buffer | null;
}

/** Splits the output of `git cat-file --batch` into objects, whatever the chunk boundaries are. */
export async function* parseBatch(chunks: AsyncIterable<Buffer>): AsyncGenerator<Blob> {
  let pending: Buffer[] = [];
  let size = 0;
  let header: { oid: string; length: number } | null = null;
  const take = () => {
    const all = pending.length === 1 ? pending[0]! : Buffer.concat(pending);
    pending = [];
    size = 0;
    return all;
  };
  for await (const chunk of chunks) {
    pending.push(chunk);
    size += chunk.length;
    if (header && size < header.length + 1) continue;
    let buffer = take();
    for (;;) {
      if (!header) {
        const newline = buffer.indexOf(10);
        if (newline < 0) break;
        const [oid = '', type, length] = buffer.toString('latin1', 0, newline).split(' ');
        buffer = buffer.subarray(newline + 1);
        if (type === 'missing') {
          yield { oid, data: null };
          continue;
        }
        header = { oid, length: Number(length) };
      }
      if (buffer.length < header.length + 1) break;
      yield { oid: header.oid, data: buffer.subarray(0, header.length) };
      buffer = buffer.subarray(header.length + 1);
      header = null;
    }
    if (buffer.length) {
      pending = [buffer];
      size = buffer.length;
    }
  }
}

/** Reads objects from the local cache only; missing ones come back with `data: null`. */
export function readBlobs(cwd: string, oids: string[]): AsyncGenerator<Blob> {
  const child = spawn('git', ['cat-file', '--batch', '--buffer'], {
    cwd,
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1' },
  });
  child.stdin.on('error', () => {});
  child.stdin.end(oids.join('\n') + '\n');
  return parseBatch(child.stdout);
}

/** Splits a list into batches. */
export function batches<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Runs `work` over the items, `limit` at a time, trying each one up to `attempts` times. */
export async function runPool<T>(items: T[], limit: number, attempts: number, work: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift())
      for (let attempt = 1; ; attempt++) {
        try {
          await work(item);
          break;
        } catch (error) {
          if (attempt >= attempts) throw error;
        }
      }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/**
 * Downloads the given objects from the remote. Large requests make GitHub stall while it packs them, so they are split;
 * finished batches stay in the cache if a later one fails.
 */
export async function fetchBlobs(cwd: string, oids: string[], batchSize: number, onProgress?: (done: number) => void): Promise<void> {
  const args = ['-c', 'fetch.negotiationAlgorithm=noop', '-c', 'gc.auto=0', 'fetch', '-q', 'origin'];
  args.push('--no-tags', '--no-write-fetch-head', '--filter=blob:none', '--stdin');
  let done = 0;
  await runPool(batches(oids, batchSize), 4, 4, async (batch) => {
    await git(cwd, args, batch.join('\n') + '\n');
    onProgress?.((done += batch.length));
  });
}
