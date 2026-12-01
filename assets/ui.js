// Small page-building helpers shared by the website's scripts (Deals and Saved pages).
// Every value is put on the page as plain text (textContent), never as HTML.

import { icon } from './icons.js';

/** el('p', { class: 'x', text: 'Hi' }, child, ...) -> <p class="x">Hi</p> */
export function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** plural(3, 'deal', 'deals') -> "3 deals" */
export function plural(n, one, many) {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** Puts the icons into the page's own markup (<span data-icon="search">). */
export function fillIcons(root) {
  for (const slot of root.querySelectorAll('[data-icon]')) slot.replaceWith(icon(slot.dataset.icon, slot.className));
}

/**
 * Says something to screen reader users without moving them, through a polite live region that
 * the page already has (<p class="visually-hidden" id="announce" aria-live="polite">).
 */
export function announce(text) {
  const box = document.getElementById('announce');
  if (!box) return;
  // Clearing first makes the same words get read again if they repeat.
  box.textContent = '';
  setTimeout(() => {
    box.textContent = text;
  }, 60);
}
