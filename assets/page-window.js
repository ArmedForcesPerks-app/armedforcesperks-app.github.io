// Which page numbers to show under a long list: the first and last page, the current page and the
// one on each side, and a gap ("...") wherever pages are left out, like 1 ... 5 6 7 ... 347.
// The same number of slots shows whichever page is open, so the buttons never jump around.
// Plain functions with no page code in them, so tests can run them (tools/site-logic/test.mjs).

const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/**
 * The page buttons for page `page` of `count`: numbers, and 'gap' where pages are left out.
 * `siblings` is how many pages show on each side of the current one.
 */
export function pageWindow(page, count, siblings = 1) {
  const boundary = 1;
  const start = range(1, Math.min(boundary, count));
  const end = range(Math.max(count - boundary + 1, boundary + 1), count);
  const midStart = Math.max(Math.min(page - siblings, count - boundary - siblings * 2 - 1), boundary + 2);
  const midEnd = Math.min(Math.max(page + siblings, boundary + siblings * 2 + 2), end.length > 0 ? end[0] - 2 : count - 1);
  return [
    ...start,
    ...(midStart > boundary + 2 ? ['gap'] : boundary + 1 < count - boundary ? [boundary + 1] : []),
    ...range(midStart, midEnd),
    ...(midEnd < count - boundary - 1 ? ['gap'] : count - boundary > boundary ? [count - boundary] : []),
    ...end,
  ];
}

/** How many pages `total` items make, `size` to a page (always at least 1, so an empty list is "page 1 of 1"). */
export function pageCount(total, size) {
  return Math.max(1, Math.ceil(total / size));
}

/** A page number from a page address ("?page=3"): a whole number from 1 up to `count`, else 1. */
export function pageFromParam(value, count = Infinity) {
  const n = /^\d{1,5}$/.test(value ?? '') ? Number(value) : 1;
  return Math.min(Math.max(n, 1), count);
}

/** How many items a page can hold: the visitor picks one (?per=50). The first is the usual. */
export const PAGE_SIZES = [25, 50, 100];

/** A page size from a page address ("?per=50"): one of PAGE_SIZES, else the usual 25. */
export function sizeFromParam(value) {
  const n = /^\d{1,3}$/.test(value ?? '') ? Number(value) : 0;
  return PAGE_SIZES.includes(n) ? n : PAGE_SIZES[0];
}
