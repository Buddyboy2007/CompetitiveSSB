import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

/**
 * Serves the generated data straight from disk while developing. Vite lists the public folder once and
 * loses files when a refresh swaps the folder, then answers with the page's HTML instead of the data.
 */
export function serveData(dir: string) {
  const root = path.resolve(dir);
  return (request: IncomingMessage, response: ServerResponse): void => {
    let name = '';
    try {
      name = decodeURIComponent((request.url ?? '/').split('?')[0]!);
    } catch {
      // A malformed address is answered below like any other missing file.
    }
    const file = path.join(root, name);
    const found = file.startsWith(root + path.sep) && file.endsWith('.json') && fs.statSync(file, { throwIfNoEntry: false })?.isFile();
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Cache-Control', 'no-cache');
    response.statusCode = found ? 200 : 404;
    response.end(found ? fs.readFileSync(file) : '{"error":"not found"}');
  };
}
