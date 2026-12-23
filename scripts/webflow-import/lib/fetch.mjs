// Cached HTTP fetching for the Webflow importer.
//
// Every response is kept under the cache directory, so re-running the import
// (until the Webflow freeze) only downloads what is new. Pass `--refresh` to
// fetch pages again; assets are content-addressed by Webflow and never change.

import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const UA = 'Mozilla/5.0 (compatible; site-importer/1.0)';

function cacheKey(url) {
  return createHash('sha256').update(url).digest('hex').slice(0, 32);
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export function createFetcher({ cacheDir, refreshPages = false }) {
  async function get(url, { binary = false, page = false } = {}) {
    const file = join(cacheDir, cacheKey(url));
    const useCache = !(page && refreshPages);
    if (useCache && (await exists(file))) {
      const buf = await readFile(file);
      return binary ? buf : buf.toString('utf8');
    }
    let lastError;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
        if (res.status === 404) throw Object.assign(new Error(`404 ${url}`), { status: 404 });
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        const buf = Buffer.from(await res.arrayBuffer());
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, buf);
        return binary ? buf : buf.toString('utf8');
      } catch (error) {
        lastError = error;
        if (error.status === 404) break;
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      }
    }
    throw lastError;
  }
  return { get };
}

/** Runs `fn` over `items` with at most `limit` in flight. */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
