#!/usr/bin/env node
// Compares the built site (dist/) with the live Webflow pages, element by
// element, after the same asset rewrite the importer applies.
//
//   node scripts/webflow-import/verify.mjs [--config webflow-import.config.mjs]
//
// Differences that are expected and ignored: Webflow's data-wf-domain
// attribute and generator tag, comments, whitespace between elements,
// attribute order.

import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { createAssetStore } from './lib/assets.mjs';
import { joinPaginatedLists } from './lib/pagination.mjs';
import { applyReplacements, isElement, isText, parse, rewriteMarkup } from './lib/html.mjs';

const args = process.argv.slice(2);
const configPath = resolve(args.includes('--config') ? args[args.indexOf('--config') + 1] : 'webflow-import.config.mjs');
const config = (await import(pathToFileURL(configPath))).default;
const root = dirname(configPath);
const origin = config.origin.replace(/\/$/, '');
const assets = createAssetStore({ fetcher: null, publicDir: '/dev/null', prefixes: config.prefixes || {}, mirror: config.mirror || {} });

const cacheFile = (url) => join(root, '.webflow-cache', createHash('sha256').update(url).digest('hex').slice(0, 32));

const IGNORE_ATTRS = new Set(['data-wf-domain', 'integrity']);
const LIST_ATTRS = new Set(['srcset', 'imagesrcset', 'style', 'sizes']);
const rewriteAttr = (name, value) => (LIST_ATTRS.has(name) ? assets.rewrite(value) : assets.rewriteUrlValue(value));

function lines(node, out = [], depth = 0) {
  for (const c of node.childNodes || []) {
    if (isText(c)) {
      // <noscript> contents are markup kept as text; compare them as parsed markup
      // ("<img />" and "<img>" are the same).
      const raw = ['script', 'style'].includes(node.tagName)
        ? assets.rewrite(c.value)
        : node.tagName === 'noscript'
          ? rewriteMarkup(c.value, rewriteAttr, assets.rewrite)
          : c.value;
      const t = raw.replace(/\s+/g, ' ').trim();
      if (t) out.push(`${'  '.repeat(depth)}"${t.slice(0, 200)}${t.length > 200 ? `…[${t.length}]` : ''}"`);
    } else if (isElement(c)) {
      if (c.tagName === 'meta' && c.attrs.some((a) => a.name === 'name' && a.value === 'generator')) continue;
      const attrs = c.attrs
        .filter((a) => !IGNORE_ATTRS.has(a.name))
        .map((a) => `${a.name}="${rewriteAttr(a.name, a.value).replace(/\s+/g, ' ').trim()}"`)
        .sort()
        .join(' ');
      out.push(`${'  '.repeat(depth)}<${c.tagName}${attrs ? ` ${attrs}` : ''}>`);
      lines(c.content || c, out, depth + 1);
    }
  }
  return out;
}

const routes = [...config.pages];
for (const col of config.collections || []) {
  if (col.template === false) continue;
  const files = await import('node:fs').then((fs) => fs.readdirSync(join(root, 'src/content', col.name)));
  for (const f of files) routes.push(`${col.path}/${f.replace(/\.json$/, '')}`);
}

let failures = 0;
for (const route of routes) {
  let live;
  try {
    live = await readFile(cacheFile(origin + route), 'utf8');
  } catch {
    if (route === config.notFound) live = await (await fetch(origin + route)).text();
    else {
      console.log(`?  ${route}: not in cache`);
      continue;
    }
  }
  const built = await readFile(join(root, 'dist', route === '/' ? 'index.html' : `${route.slice(1)}.html`), 'utf8');
  const liveDoc = parse(live);
  await joinPaginatedLists(liveDoc, origin + route, (url) => readFile(cacheFile(url), 'utf8'));
  applyReplacements(liveDoc, config.replace);
  const a = lines(liveDoc);
  const b = lines(parse(built));
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (i === a.length && i === b.length) {
    console.log(`ok ${route} (${a.length} nodes)`);
    continue;
  }
  failures++;
  console.log(`!! ${route}: first difference at node ${i} of ${a.length} (built has ${b.length})`);
  console.log(`   live : ${a.slice(i, i + 3).join('\n          ')}`);
  console.log(`   built: ${b.slice(i, i + 3).join('\n          ')}`);
}
console.log(failures ? `\n${failures} page(s) differ` : '\nAll pages match');
process.exitCode = failures ? 1 : 0;
