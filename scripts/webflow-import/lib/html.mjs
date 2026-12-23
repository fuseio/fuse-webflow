// parse5 helpers: parse, walk, read and change nodes, and serialize to Astro.

import { parse, parseFragment, serialize, serializeOuter } from 'parse5';

export { parse, parseFragment };

export const isElement = (n) => n && typeof n.tagName === 'string';
export const isText = (n) => n && n.nodeName === '#text';
export const isComment = (n) => n && n.nodeName === '#comment';

export function attr(node, name) {
  const a = node.attrs?.find((x) => x.name === name);
  return a ? a.value : undefined;
}

export function setAttr(node, name, value) {
  const a = node.attrs.find((x) => x.name === name);
  if (value === undefined || value === null) {
    node.attrs = node.attrs.filter((x) => x.name !== name);
  } else if (a) {
    a.value = value;
  } else {
    node.attrs.push({ name, value });
  }
}

export function classes(node) {
  return (attr(node, 'class') || '').split(/\s+/).filter(Boolean);
}

export function hasClass(node, cls) {
  return isElement(node) && classes(node).includes(cls);
}

export function children(node) {
  return node.childNodes || (node.content ? node.content.childNodes : []);
}

export function* walk(node) {
  yield node;
  for (const c of node.childNodes || []) yield* walk(c);
  if (node.content) yield* walk(node.content); // <template>
}

export function find(node, pred) {
  for (const n of walk(node)) if (pred(n)) return n;
  return undefined;
}

export function findAll(node, pred) {
  const out = [];
  for (const n of walk(node)) if (pred(n)) out.push(n);
  return out;
}

export function textContent(node) {
  if (isText(node)) return node.value;
  return (node.childNodes || []).map(textContent).join('');
}

export function outerHTML(node) {
  if (node.nodeName === '#raw') return node.source;
  return isText(node) ? escapeText(node.value) : serializeOuter(node);
}

export function innerHTML(node) {
  return serialize(node);
}

export function remove(node) {
  const p = node.parentNode;
  if (!p) return;
  p.childNodes = p.childNodes.filter((c) => c !== node);
  node.parentNode = null;
}

export function replaceWith(node, replacement) {
  const p = node.parentNode;
  const i = p.childNodes.indexOf(node);
  p.childNodes[i] = replacement;
  replacement.parentNode = p;
}

export function escapeText(s) {
  return s.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** A node standing for raw Astro source in the serialized output. */
export function rawNode(source) {
  return { nodeName: '#raw', source, parentNode: null };
}

const RAW_TEXT = new Set(['script', 'style']);
const VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
]);

function escapeAttr(v) {
  return v.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/"/g, '&quot;');
}

// In Astro templates `{` and `}` open expressions, so literal braces in text
// are written as character references.
function escapeAstroText(s) {
  return escapeText(s).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
}

/**
 * Serializes nodes to Astro template source. Scripts and styles get
 * `is:inline`, so Astro keeps them exactly as Webflow published them instead
 * of bundling or scoping them. `#raw` nodes are written as they are.
 */
export function toAstro(nodes, { indent = '' } = {}) {
  let out = '';
  for (const n of nodes) out += nodeToAstro(n);
  return indent ? out.replace(/\n/g, `\n${indent}`) : out;
}

function nodeToAstro(n) {
  if (n.nodeName === '#raw') return n.source;
  if (isText(n)) {
    const p = n.parentNode;
    if (p && isElement(p) && RAW_TEXT.has(p.tagName)) return n.value;
    // parse5 keeps <noscript> contents as text; it is markup and is written back
    // as-is (a <style> in it would show &#123; if its braces were escaped).
    if (p && isElement(p) && p.tagName === 'noscript') {
      return /[{}]/.test(n.value) ? `<Fragment set:html={${JSON.stringify(n.value)}} />` : n.value;
    }
    return escapeAstroText(n.value);
  }
  if (isComment(n) || n.nodeName === '#documentType') return '';
  if (!isElement(n)) return toAstro(n.childNodes || []);
  const tag = n.tagName;
  let s = `<${tag}`;
  if (RAW_TEXT.has(tag)) s += ' is:inline';
  for (const a of n.attrs) {
    const name = a.prefix ? `${a.prefix}:${a.name}` : a.name;
    if (a.expr !== undefined) s += ` ${name}={${a.expr}}`;
    else if (a.value === '' && BOOLEAN_ATTRS.has(name)) s += ` ${name}`;
    else s += ` ${name}="${escapeAttr(a.value)}"`;
  }
  s += '>';
  if (VOID.has(tag)) return s;
  const kids = n.content ? n.content.childNodes : n.childNodes;
  s += toAstro(kids || []);
  return `${s}</${tag}>`;
}

const BOOLEAN_ATTRS = new Set([
  'allowfullscreen', 'async', 'autofocus', 'autoplay', 'checked', 'controls', 'default', 'defer',
  'disabled', 'formnovalidate', 'hidden', 'loop', 'multiple', 'muted', 'nomodule', 'novalidate',
  'open', 'playsinline', 'readonly', 'required', 'reversed', 'selected', 'itemscope',
]);

/** Element children, skipping whitespace-only text and comments. */
export function elementChildren(node) {
  return (node.childNodes || []).filter(isElement);
}

export function significantChildren(node) {
  return (node.childNodes || []).filter((c) => !isComment(c) && !(isText(c) && !c.value.trim()));
}

/**
 * Config `replace` rules: every top-level <head>/<body> element whose HTML
 * matches `match` is replaced by `html` (empty to drop it).
 */
export function applyReplacements(doc, rules = []) {
  if (!rules.length) return;
  const htmlEl = doc.childNodes.find((n) => n.tagName === 'html');
  for (const parent of htmlEl.childNodes.filter((n) => n.tagName === 'head' || n.tagName === 'body')) {
    const next = [];
    for (const n of parent.childNodes) {
      const rule = isElement(n) && rules.find((r) => r.match.test(serializeOuter(n)));
      if (!rule) {
        next.push(n);
        continue;
      }
      const frag = parent.tagName === 'head' ? parse(`<head>${rule.html}</head>`).childNodes[0].childNodes[0] : parseFragment(rule.html);
      for (const c of frag.childNodes) {
        c.parentNode = parent;
        next.push(c);
      }
    }
    parent.childNodes = next;
  }
}

/**
 * Applies `rewriteAttr(name, value)` to every attribute in an HTML string,
 * and `rewriteText` to <script>/<style> text, and serializes it back. For
 * markup parse5 keeps as text, such as <noscript> contents.
 */
export function rewriteMarkup(html, rewriteAttr, rewriteText) {
  const frag = parseFragment(html);
  for (const n of walk(frag)) {
    if (isElement(n)) for (const a of n.attrs) a.value = rewriteAttr(a.name, a.value);
    if (isText(n) && n.parentNode && ['script', 'style'].includes(n.parentNode.tagName)) n.value = rewriteText(n.value);
  }
  return serialize(frag);
}
