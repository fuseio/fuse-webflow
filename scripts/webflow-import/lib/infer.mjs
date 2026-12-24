// Template inference.
//
// Webflow renders every CMS item through one template, and every item of a
// Collection List through one item template. Comparing the rendered copies
// node by node tells the template apart from the data: whatever is the same in
// every copy is template, and whatever differs is a "hole" whose per-copy
// values become fields in the content files.

import {
  attr,
  hasClass,
  innerHTML,
  isElement,
  isText,
  outerHTML,
  rawNode,
} from './html.mjs';

const allEqual = (vals) => vals.every((v) => v === vals[0]);

function nodesForAlign(node) {
  return (node.childNodes || []).filter((c) => c.nodeName !== '#comment');
}

function sameShape(a, b) {
  if (a.nodeName === '#raw' || b.nodeName === '#raw') return a.nodeName === b.nodeName && a.source === b.source;
  if (isText(a) || isText(b)) return isText(a) && isText(b);
  return isElement(a) && isElement(b) && a.tagName === b.tagName;
}

/**
 * Aligns parallel copies of one subtree. Returns a template subtree in which
 * holes are marked: attributes get `expr`, children are replaced with `#raw`
 * nodes, and every hole is listed in `holes` with its value in each copy.
 */
export function align(copies, holes = [], ctx = { path: [] }) {
  const first = copies[0];

  if (first.nodeName === '#raw') return first;

  if (copies.every(isText)) {
    const vals = copies.map((c) => c.value);
    if (allEqual(vals)) return { ...first, parentNode: null };
    const norm = vals.map((v) => v.replace(/\s+/g, ' ').trim());
    if (allEqual(norm)) return { ...first, parentNode: null };
    const h = addHole(holes, 'text', vals.map((v) => v.trim()), ctx);
    const lead = /^\s/.test(vals[0]) ? ' ' : '';
    const trail = /\s$/.test(vals[0]) ? ' ' : '';
    return rawNode(`${lead}{${h.ref}}${trail}`);
  }

  if (!copies.every((c) => sameShape(c, first))) {
    const h = addHole(holes, 'html', copies.map(outerHTML), ctx);
    return rawNode(`<Fragment set:html={${h.ref}} />`);
  }

  const el = { ...first, attrs: [], childNodes: [], parentNode: null };
  const names = [];
  for (const c of copies) for (const a of c.attrs) if (!names.includes(a.name)) names.push(a.name);
  for (const name of names) {
    const vals = copies.map((c) => attr(c, name));
    if (allEqual(vals) && vals[0] !== undefined) {
      el.attrs.push({ name, value: vals[0] });
    } else {
      const h = addHole(holes, 'attr', vals, { ...ctx, tag: first.tagName, attr: name, node: first });
      el.attrs.push({ name, expr: h.ref });
    }
  }

  const childCtx = { ...ctx, path: [...ctx.path, first.tagName], node: first };

  // Rich text, scripts and styles are content as a whole.
  if (hasClass(first, 'w-richtext') || first.tagName === 'script' || first.tagName === 'style') {
    const vals = copies.map(innerHTML);
    if (allEqual(vals)) {
      el.childNodes = first.childNodes;
    } else {
      const h = addHole(holes, 'html', vals, { ...childCtx, richtext: true });
      // Astro leaves the contents of an inline <script>/<style> alone, so an
      // expression there would be printed as is: set the contents instead.
      if (first.tagName === 'script' || first.tagName === 'style') el.attrs.push({ name: 'set:html', expr: h.ref });
      else el.childNodes = [rawNode(`<Fragment set:html={${h.ref}} />`)];
    }
    return el;
  }

  const kidLists = copies.map(nodesForAlign);

  // An empty CMS binding renders no text at all: still a text field.
  if (kidLists.every((k) => k.length === 0 || (k.length === 1 && isText(k[0])))) {
    const vals = kidLists.map((k) => (k.length ? k[0].value : ''));
    if (allEqual(vals)) {
      el.childNodes = kidLists[0].map((k) => ({ ...k, parentNode: el }));
    } else {
      const h = addHole(holes, 'text', vals.map((v) => v.trim()), childCtx);
      el.childNodes = [rawNode(`{${h.ref}}`)];
    }
    return el;
  }

  const sameKids =
    allEqual(kidLists.map((k) => k.length)) &&
    kidLists[0].every((k, i) => kidLists.every((list) => sameShape(list[i], k)));

  if (!sameKids) {
    const vals = copies.map(innerHTML);
    const h = addHole(holes, 'html', vals, childCtx);
    el.childNodes = [rawNode(`<Fragment set:html={${h.ref}} />`)];
    return el;
  }

  el.childNodes = kidLists[0].map((_, i) => {
    const child = align(kidLists.map((k) => k[i]), holes, childCtx);
    child.parentNode = el;
    return child;
  });
  return el;
}

function addHole(holes, kind, values, ctx) {
  // The same value in several places (title, og:title, the heading) is one field.
  // Class lists are not shared: one that carries w-dyn-bind-empty is worked
  // out from its own element's field, which differs from element to element.
  const key = JSON.stringify(values);
  const existing = ctx.attr !== 'class' && holes.find((h) => h.key === key && h.contexts[0].attr !== 'class' && (h.kind === kind || (h.kind !== 'html') === (kind !== 'html')));
  if (existing) {
    existing.contexts.push(ctx);
    return existing;
  }
  const hole = { id: holes.length, kind, values, key, contexts: [ctx], ref: `__hole${holes.length}__` };
  holes.push(hole);
  return hole;
}

const camel = (s) =>
  s
    .replace(/[^a-zA-Z0-9]+(.)?/g, (m, c) => (c ? c.toUpperCase() : ''))
    .replace(/^[A-Z]/, (c) => c.toLowerCase())
    .replace(/^(\d)/, '_$1');

/** A readable name for a field from where it appears in the template. */
export function nameFromContext(hole) {
  for (const ctx of hole.contexts) {
    const node = ctx.node;
    if (ctx.tag === 'meta' && ctx.attr === 'content') {
      const key = attr(node, 'property') || attr(node, 'name');
      if (key) return camel(key.replace(/^og:/, 'og-').replace(/^twitter:/, 'twitter-'));
    }
  }
  const ctx = hole.contexts[0];
  const parent = ctx.path[ctx.path.length - 1] || 'field';
  if (ctx.richtext) return 'body';
  if (hole.kind === 'text') {
    if (ctx.path.includes('title')) return 'title';
    const heading = [...ctx.path].reverse().find((t) => /^h[1-6]$/.test(t));
    if (heading) return heading === 'h1' ? 'heading' : `${heading}Text`;
    return `${parent}Text`;
  }
  if (hole.kind === 'attr') {
    const cls = attr(ctx.node, 'class');
    const hint = cls ? camel(cls.split(/\s+/)[0]) : ctx.tag;
    return camel(`${hint}-${ctx.attr}`);
  }
  return `${parent}Html`;
}

export function uniqueName(base, taken) {
  let name = base || 'field';
  let i = 2;
  while (taken.has(name)) name = `${base}${i++}`;
  taken.add(name);
  return name;
}

/** Replaces hole placeholders in emitted source with real expressions. */
export function fillRefs(source, holes, exprFor) {
  return source.replace(/__hole(\d+)__/g, (m, id) => exprFor(holes[Number(id)]));
}
