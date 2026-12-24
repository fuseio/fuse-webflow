// Webflow-hosted assets: find their URLs, download them into public/wf/ and
// point every reference at the local copy. Webflow's CDN stops serving a site's
// files some time after the plan is cancelled, so nothing may be left on it.

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { mapLimit } from './fetch.mjs';

export const WEBFLOW_HOSTS = [
  'cdn.prod.website-files.com',
  'uploads-ssl.webflow.com',
  'assets-global.website-files.com',
  'assets.website-files.com',
  'global-uploads.webflow.com',
  'd3e54v103j8qbb.cloudfront.net', // Webflow's copy of jQuery
];

const TEXT_TYPES = /\.(css|js|mjs|json|svg|txt|html)$/i;

function hostPattern(hosts) {
  const alt = hosts.map((h) => h.replace(/\./g, '\\.')).join('|');
  // Paths may contain parentheses ("image (19).png" is served as image%20(19).png),
  // so they are matched and an unbalanced closing one (from CSS url(...)) is
  // given back afterwards. A comma directly followed by another URL ends a path
  // (Webflow joins background video sources that way).
  const path = `(?:(?!,https?:)[^\\s"'<>\\\\])*`;
  return {
    // In CSS an unquoted url(...) ends at the first ")" and a quoted one at its quote.
    cssUrl: new RegExp(`url\\(\\s*(?:(["'])(?:https?:)?//(${alt})(/[^"']*)\\1|(?:https?:)?//(${alt})(/(?:\\\\.|[^()\\s"'\\\\])*))\\s*\\)`, 'g'),
    plain: new RegExp(`(?:https?:)?//(${alt})(/${path})`, 'g'),
    escaped: new RegExp(`(?:https?:)?\\\\/\\\\/(${alt})((?:\\\\/(?:(?!,https?:)[^\\s"'<>\\\\])*)+)`, 'g'),
  };
}

/** Splits a matched path into the part inside the URL and trailing text. */
function balance(path) {
  let end = path.length;
  const opens = (s) => (s.match(/\(/g) || []).length;
  const closes = (s) => (s.match(/\)/g) || []).length;
  while (end > 0 && closes(path.slice(0, end)) > opens(path.slice(0, end))) {
    end = path.lastIndexOf(')', end - 1);
  }
  // Trailing punctuation from prose ("see https://…/a.png.") is not part of it.
  while (end > 0 && /[.,;:!?]/.test(path[end - 1])) end--;
  return [path.slice(0, end), path.slice(end)];
}

/**
 * `mirror` maps other hosts to local folders ({ 'cdn.example.com': '/vendor/x' }):
 * files referenced from them are downloaded and served from that folder, the
 * same way as Webflow's own CDN files.
 */
export function createAssetStore({ fetcher, publicDir, hosts: baseHosts = WEBFLOW_HOSTS, prefixes = {}, mirror = {} }) {
  const hosts = [...baseHosts, ...Object.keys(mirror)];
  const pattern = hostPattern(hosts);
  const queued = new Map(); // remote URL -> local URL
  const done = new Set();
  const failed = new Map();

  // Local copies get plain names ("IMG 3D — lock, key.png" becomes
  // "IMG-3D-lock-key.png"): spaces, commas and parentheses break srcset and
  // unquoted CSS url(), and servers differ on decoding %-escapes. Webflow
  // prefixes every upload with a unique id, so names stay distinct.
  const owners = new Map(); // local path -> remote URL
  function localFor(host, path) {
    // Webflow sometimes writes the folder separator as %2F.
    const segments = path.replace(/%2F/gi, '/').split('/').map((seg) => {
      let s = seg;
      try {
        s = decodeURIComponent(seg);
      } catch {}
      const dot = s.lastIndexOf('.');
      const [stem, ext] = dot > 0 ? [s.slice(0, dot), s.slice(dot)] : [s, ''];
      const clean = (x) => x.normalize('NFKD').replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/-{2,}/g, '-');
      return clean(stem).replace(/^-|-$/g, '') + clean(ext);
    });
    const base = mirror[host] ? mirror[host].replace(/\/$/, '') : host === 'd3e54v103j8qbb.cloudfront.net' ? '/wf/_cf' : '/wf';
    return base + segments.join('/');
  }

  function track(host, path) {
    const clean = path.split(/[?#]/)[0];
    const remote = `https://${host}${clean}`;
    const local = localFor(host, clean);
    if (!clean.endsWith('/')) {
      if (owners.has(local) && owners.get(local) !== remote) {
        throw new Error(`Two assets map to ${local}: ${owners.get(local)} and ${remote}`);
      }
      owners.set(local, remote);
    }
    if (clean.endsWith('/')) folders.add(`${host}${clean}`);
    else if (!queued.has(remote)) queued.set(remote, local);
    return local;
  }

  // Scripts that build asset URLs from a folder and a file name
  // (B="https://cdn…/<site>/", l=e=>B+e, l("6aff…_mark.svg")): queue the
  // file names found next to the folder.
  const folders = new Set();
  function trackFileNames(text) {
    if (!folders.size) return;
    for (const m of text.matchAll(/["'`]([0-9a-f]{24}_[^"'`\s/]+\.[a-z0-9]{2,5})["'`]/gi)) {
      for (const folder of folders) {
        const i = folder.indexOf('/');
        track(folder.slice(0, i), folder.slice(i) + m[1]);
      }
    }
  }

  /** Rewrites asset URLs (and configured prefixes) in any text. */
  function rewrite(text) {
    if (!text) return text;
    // In an unquoted url() parentheses and spaces are written escaped: "\(".
    let out = text.replace(pattern.cssUrl, (m, q, qHost, qPath, host, path) =>
      q ? `url(${q}${track(qHost, qPath)}${q})` : `url(${track(host, path.replace(/\\(.)/g, '$1'))})`,
    );
    out = out.replace(pattern.plain, (m, host, raw) => {
      const [path, rest] = balance(raw);
      return path.length > 1 ? track(host, path) + rest : m;
    });
    out = out.replace(pattern.escaped, (m, host, raw) => {
      const [path, rest] = balance(raw);
      const local = track(host, path.replace(/\\\//g, '/'));
      return local.replace(/\//g, '\\/') + rest;
    });
    trackFileNames(out);
    for (const [from, to] of Object.entries(prefixes)) out = out.split(from).join(to);
    return out;
  }

  /** Relative url(...) in a stylesheet, resolved against where it was served. */
  function rewriteCssRelative(css, remoteUrl) {
    return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, ref) => {
      if (/^(data:|https?:|\/\/|\/wf\/|#)/.test(ref)) return m;
      const abs = new URL(ref, remoteUrl);
      if (!hosts.includes(abs.host)) return m;
      return `url(${q}${track(abs.host, abs.pathname)}${q})`;
    });
  }

  async function flush() {
    // Downloaded text files can reference more assets; loop until none are new.
    for (;;) {
      const todo = [...queued.keys()].filter((u) => !done.has(u) && !failed.has(u));
      if (!todo.length) break;
      await mapLimit(todo, 8, async (remote) => {
        done.add(remote);
        const local = queued.get(remote);
        const file = join(publicDir, local);
        // Webflow's own plugin files (empty-image placeholder…) are only on its CloudFront host.
        const get = (opts) =>
          fetcher.get(remote, opts).catch((error) => {
            if (!remote.includes('/plugins/')) throw error;
            return fetcher.get(remote.replace(/^https:\/\/[^/]+/, 'https://d3e54v103j8qbb.cloudfront.net'), opts);
          });
        try {
          if (TEXT_TYPES.test(local)) {
            let text = await get();
            if (/\.css$/i.test(local)) text = rewriteCssRelative(text, remote);
            text = rewrite(text);
            await mkdir(dirname(file), { recursive: true });
            await writeFile(file, text);
          } else {
            const buf = await get({ binary: true });
            await mkdir(dirname(file), { recursive: true });
            await writeFile(file, buf);
          }
        } catch (error) {
          failed.set(remote, error.message);
        }
      });
    }
    return { count: done.size - failed.size, failed };
  }

  /**
   * For an attribute whose whole value is one URL, or URLs joined by commas
   * (Webflow's data-video-urls): such URLs can hold raw spaces
   * ("…_How To Subscribe-poster.jpg"), which rewrite() would cut short.
   */
  const fullUrl = new RegExp(`^(?:https?:)?//(${hosts.map((h) => h.replace(/\./g, '\\.')).join('|')})(/.*)$`);
  function rewriteUrlValue(value) {
    if (!value || !/^(?:https?:)?\/\//.test(value.trim())) return rewrite(value);
    const parts = value.trim().split(/,(?=\s*(?:https?:)?\/\/)/);
    if (!parts.every((part) => fullUrl.test(part.trim()))) return rewrite(value);
    return parts
      .map((part) => {
        const [, host, path] = part.trim().match(fullUrl);
        return track(host, path);
      })
      .join(',');
  }

  return { rewrite, rewriteUrlValue, flush, failed };
}
