// Webflow paginates long CMS lists through a query parameter
// (?fba075f1_page=2). A static host serves the same file whatever the query
// says, so page 2 would show page 1 again. Each paginated list is therefore
// joined into one: the items of every page are added to the first page's
// list, in order, and the pagination links are removed. (Sites that load
// every page with a script, like Finsweet's "render-all", end up with the
// same list.)

import { attr, elementChildren, find, findAll, hasClass, parse } from './html.mjs';

const nextLink = (wrapper) => find(wrapper, (n) => hasClass(n, 'w-pagination-next'));

/**
 * Joins the pages of every paginated list in `doc` (the parsed page at
 * `pageUrl`). `get(url)` returns a page's HTML. Returns one line per list.
 */
export async function joinPaginatedLists(doc, pageUrl, get) {
  const notes = [];
  for (const wrapper of findAll(doc, (n) => hasClass(n, 'w-pagination-wrapper'))) {
    const list = wrapper.parentNode;
    const items = elementChildren(list).find((n) => hasClass(n, 'w-dyn-items'));
    const href = attr(nextLink(wrapper) || {}, 'href') || '';
    const param = href.match(/^\?([A-Za-z0-9]+_page)=\d+$/)?.[1];
    if (!items || !param) continue;

    const seen = new Set([pageUrl]);
    let next = href;
    let pages = 1;
    while (next && pages < 200) {
      const url = new URL(next, pageUrl).href;
      if (seen.has(url)) break;
      seen.add(url);
      const page = parse(await get(url));
      const other = findAll(page, (n) => hasClass(n, 'w-pagination-wrapper')).find((w) =>
        findAll(w, (n) => (attr(n, 'href') || '').startsWith(`?${param}=`)).length,
      );
      if (!other) break;
      const otherItems = elementChildren(other.parentNode).find((n) => hasClass(n, 'w-dyn-items'));
      for (const item of elementChildren(otherItems || { childNodes: [] })) {
        item.parentNode = items;
        items.childNodes.push(item);
      }
      pages++;
      next = attr(nextLink(other) || {}, 'href') || '';
    }
    list.childNodes = list.childNodes.filter((n) => n !== wrapper);
    notes.push(`${pages} pages (?${param}=N) joined into one list of ${elementChildren(items).length} items`);
  }
  return notes;
}
