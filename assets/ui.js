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

/**
 * Ends the wait that a page built by a script starts with (<main data-building>, see style.css): the
 * footer and the notice under the list stay out of sight until the first screen is drawn, so they
 * don't jump down the screen when the list arrives.
 */
export function pageReady() {
  document.getElementById('main')?.removeAttribute('data-building');
}

/**
 * orList(['a']) -> "a", orList(['a', 'b']) -> "a or b", orList(['a', 'b', 'c']) -> "a, b, or c": a list in a sentence,
 * with the comma before "or" once there are three or more (the same rule the app's text follows).
 */
export function orList(words) {
  if (words.length < 3) return words.join(' or ');
  return `${words.slice(0, -1).join(', ')}, or ${words[words.length - 1]}`;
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
