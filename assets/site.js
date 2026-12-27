// Small things every page shares (a deferred script in every page's <head>):
//   1. The Appearance box: pick a color scheme (Colorful, Navy and gold, Bright blue) and Light, Dark or
//      Match my device. The choice is kept only in this browser (localStorage), never sent anywhere.
//      assets/look.js has already applied a saved choice before the page was drawn.
//   2. The "Before you email us" box: shown before any email link opens the visitor's own email app,
//      so nobody sends a Social Security number or an ID by mistake.
//   3. The menu bar at big text: it follows the visitor down the page, but once it would cover more than a
//      quarter of the window (big text on a small phone) it scrolls away with the page instead.
// Nothing here talks to a server. Keep SCHEMES in step with look.js and the looks in style.css.
(function () {
  'use strict';

  var SCHEMES = ['colorful', 'navy', 'bright']; // the first is the default and sets no attribute
  var NAMES = { colorful: 'Colorful', navy: 'Navy and gold', bright: 'Bright blue' };
  var HINTS = { colorful: 'Navy, with a color for each category', navy: 'Deep navy with gold highlights', bright: 'Crisp, electric blue' };
  var MODES = [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']];
  var KEY = 'afp.look.v1';
  var root = document.documentElement;
  var hasDialog = typeof HTMLDialogElement === 'function';

  /** Builds an element: h('p', {class: 'x', text: 'Hi'}, child, ...). Text goes in as text, never as HTML. */
  function h(tag, attrs) {
    var node = document.createElement(tag);
    for (var k in attrs || {}) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k) || attrs[k] === null || attrs[k] === undefined || attrs[k] === false) continue;
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k] === true ? '' : String(attrs[k]));
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  // ---------------------------------------------------------------------------
  // Appearance
  // ---------------------------------------------------------------------------

  function currentLook() {
    var scheme = root.getAttribute('data-scheme');
    var mode = root.getAttribute('data-mode');
    return { scheme: SCHEMES.indexOf(scheme) > 0 ? scheme : SCHEMES[0], mode: mode === 'light' || mode === 'dark' ? mode : 'auto' };
  }

  function hex(rgb) {
    var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb);
    if (!m) return null;
    return '#' + [m[1], m[2], m[3]].map(function (v) { return ('0' + Number(v).toString(16)).slice(-2); }).join('');
  }

  /** Browser toolbars take the menu bar's color, so they follow the look too. */
  function syncThemeColor() {
    var header = document.querySelector('.site-header');
    var color = header && hex(getComputedStyle(header).backgroundColor);
    if (!color) return;
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', color);
  }

  function describe(look) {
    var mode = look.mode === 'auto' ? 'matches your device' : look.mode;
    return NAMES[look.scheme] + ', ' + mode;
  }

  function applyLook(look, save) {
    if (look.scheme === SCHEMES[0]) root.removeAttribute('data-scheme');
    else root.setAttribute('data-scheme', look.scheme);
    if (look.mode === 'auto') root.removeAttribute('data-mode');
    else root.setAttribute('data-mode', look.mode);
    if (save) {
      try {
        localStorage.setItem(KEY, JSON.stringify(look));
      } catch (e) {
        // This browser won't let the site store anything: the look lasts until the page is closed.
      }
    }
    syncThemeColor();
    var labels = document.querySelectorAll('[data-look-now]');
    for (var i = 0; i < labels.length; i++) labels[i].textContent = describe(look);
    document.dispatchEvent(new CustomEvent('afp:look-change', { detail: look }));
  }

  var lookDialog = null;

  function swatches(scheme) {
    var count = scheme === 'colorful' ? 8 : scheme === 'navy' ? 4 : 4;
    var strip = h('span', { class: 'look-sw sw-' + scheme, 'aria-hidden': 'true' });
    for (var i = 0; i < count; i++) strip.appendChild(h('i'));
    return strip;
  }

  function radio(group, value, text, hint, checked, extra) {
    var input = h('input', { type: 'radio', name: group, value: value, checked: checked });
    var words = h('span', { class: 'look-words' }, h('span', { class: 'look-name', text: text }), hint ? h('span', { class: 'look-hint', text: hint }) : null);
    return h('label', { class: 'look-opt' }, input, words, extra || null);
  }

  function buildLookDialog() {
    var look = currentLook();
    var schemeBox = h('fieldset', { class: 'look-group' }, h('legend', { class: 'sec-title', text: 'Color scheme' }));
    SCHEMES.forEach(function (s) {
      schemeBox.appendChild(radio('afp-scheme', s, NAMES[s], HINTS[s], s === look.scheme, swatches(s)));
    });
    var modeBox = h('fieldset', { class: 'look-group' }, h('legend', { class: 'sec-title', text: 'Light or dark' }));
    var seg = h('div', { class: 'look-seg' });
    MODES.forEach(function (m) {
      seg.appendChild(radio('afp-mode', m[0], m[1], null, m[0] === look.mode));
    });
    modeBox.appendChild(seg);
    var done = h('button', { type: 'button', class: 'btn btn-primary', text: 'Done' });
    var dialog = h(
      'dialog',
      { class: 'sheet look-sheet', 'aria-labelledby': 'look-title' },
      h(
        'div',
        { class: 'sheet-body' },
        h('h2', { class: 'sheet-title', id: 'look-title', text: 'Appearance' }),
        h('p', { class: 'sheet-sub', text: 'Pick how the site looks. It is saved only in this browser: no account, no cookie.' }),
        schemeBox,
        modeBox,
        done
      )
    );
    dialog.addEventListener('change', function (e) {
      var t = e.target;
      var now = currentLook();
      if (t.name === 'afp-scheme') now.scheme = t.value;
      else if (t.name === 'afp-mode') now.mode = t.value;
      else return;
      applyLook(now, true);
    });
    done.addEventListener('click', function () {
      dialog.close();
    });
    // A click on the dimmed area around the box closes it too.
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) dialog.close();
    });
    document.body.appendChild(dialog);
    return dialog;
  }

  function openLook(opener) {
    if (!lookDialog) lookDialog = buildLookDialog();
    var look = currentLook();
    var inputs = lookDialog.querySelectorAll('input');
    for (var i = 0; i < inputs.length; i++) inputs[i].checked = inputs[i].value === (inputs[i].name === 'afp-scheme' ? look.scheme : look.mode);
    lookDialog.showModal();
    // Back to the button that opened it when the box closes.
    lookDialog.addEventListener('close', function once() {
      lookDialog.removeEventListener('close', once);
      if (opener && opener.focus) opener.focus();
    });
    var first = lookDialog.querySelector('input:checked');
    if (first) first.focus();
  }

  // The little picture on the button: a circle, half filled, the usual sign for how a page looks.
  function lookIcon() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'ic');
    svg.setAttribute('viewBox', '0 0 960 960');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var ring = document.createElementNS(ns, 'circle');
    ring.setAttribute('cx', '480');
    ring.setAttribute('cy', '480');
    ring.setAttribute('r', '360');
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', 'currentColor');
    ring.setAttribute('stroke-width', '80');
    var half = document.createElementNS(ns, 'path');
    half.setAttribute('d', 'M480 200a280 280 0 0 0 0 560Z');
    half.setAttribute('fill', 'currentColor');
    svg.appendChild(ring);
    svg.appendChild(half);
    return svg;
  }

  function addAppearance() {
    if (!hasDialog) return;
    var look = currentLook();
    // In the footer of every page.
    var links = document.querySelector('.site-footer .links');
    if (links) {
      // One line of text (not two side-by-side pieces), so a big text size wraps it instead of pushing the page wider.
      var button = h('button', { type: 'button', class: 'look-btn', 'aria-haspopup': 'dialog' }, lookIcon(), h('span', { class: 'look-text' }, 'Appearance: ', h('span', { 'data-look-now': '', text: describe(look) })));
      links.parentNode.insertBefore(h('p', { class: 'look-row' }, button), links.nextSibling);
      button.addEventListener('click', function () { openLook(button); });
    }
    // Any other "Appearance" row a page carries (the Home page's More list). It stays hidden without this script.
    var rows = document.querySelectorAll('[data-look-open]');
    for (var i = 0; i < rows.length; i++) {
      (function (row) {
        row.hidden = false;
        var parent = row.closest ? row.closest('li') : null;
        if (parent) parent.hidden = false;
        row.addEventListener('click', function () { openLook(row); });
      })(rows[i]);
    }
    var labels = document.querySelectorAll('[data-look-now]');
    for (var j = 0; j < labels.length; j++) labels[j].textContent = describe(look);
  }

  // ---------------------------------------------------------------------------
  // "Before you email us"
  // ---------------------------------------------------------------------------

  var mailDialog = null;
  // The email link waits here, not in the page's markup, until the visitor presses "Open my email app".
  var pendingMail = '';
  var NEVER_SEND = [
    'Social Security number',
    'DoD ID number or military ID card',
    'DD-214, orders, or other official documents',
    'Medical records or VA claim details',
    'Passwords, bank account, or card numbers',
  ];

  /** The link, but only if it really is an email (mailto:) link; anything else gives an empty text. */
  function mailtoOnly(href) {
    var text = String(href);
    if (!/^mailto:/i.test(text)) return '';
    try {
      return new URL(text).protocol === 'mailto:' ? 'mailto:' + text.slice(7) : '';
    } catch (e) {
      return '';
    }
  }

  function buildMailDialog() {
    var list = h('ul', { class: 'never-list' });
    NEVER_SEND.forEach(function (t) { list.appendChild(h('li', { text: t })); });
    var go = h('button', { type: 'button', class: 'btn btn-gold', text: 'Open my email app' });
    var back = h('button', { type: 'button', class: 'btn btn-secondary', text: 'Go back' });
    var dialog = h(
      'dialog',
      { class: 'sheet mail-sheet', 'aria-labelledby': 'mail-title' },
      h(
        'div',
        { class: 'sheet-body' },
        h('h2', { class: 'sheet-title', id: 'mail-title', text: 'Before you email us' }),
        h('p', { class: 'sheet-sub', text: 'Please do not put any of these in your email:' }),
        list,
        h('p', { class: 'sheet-small', text: 'We will never ask for them. Your email app opens next, and nothing is sent until you press Send there.' }),
        h('div', { class: 'sheet-buttons' }, go, back)
      )
    );
    back.addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
    go.addEventListener('click', function () {
      var target = mailtoOnly(pendingMail);
      pendingMail = '';
      dialog.close();
      if (!target) return;
      document.dispatchEvent(new CustomEvent('afp:mail-open', { detail: { href: target } }));
      window.location.href = target;
    });
    document.body.appendChild(dialog);
    return dialog;
  }

  /** Shows the notice; the visitor's own email app opens only when they press "Open my email app". */
  function showMailNotice(href) {
    var target = mailtoOnly(href);
    if (!target) return;
    pendingMail = target;
    if (!mailDialog) mailDialog = buildMailDialog();
    mailDialog.showModal();
    mailDialog.querySelector('.btn-gold').focus();
  }

  function wireMail() {
    if (!hasDialog) return;
    // The page's own scripts can ask for the notice too (the contact form does).
    window.afpMailNotice = showMailNotice;
    document.addEventListener('click', function (e) {
      // Ctrl, Cmd or Shift clicks and middle clicks are deliberate (a new tab, a copy): leave those alone.
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!link || !/^mailto:/i.test(link.getAttribute('href'))) return;
      e.preventDefault();
      showMailNotice(link.href);
    });
  }

  // ---------------------------------------------------------------------------
  // The menu bar at big text
  // ---------------------------------------------------------------------------

  // The menu bar follows the visitor down the page, which helps while it leaves most of the window to read in. With
  // big text its menu words wrap onto more rows, and on a small phone it could cover a third of the window or more.
  // Past this share of the window's height it scrolls away with the page instead (style.css, html.bar-tall). At normal
  // text size it is about a tenth of a phone's window, so nothing changes there. tools/big-text-check checks both.
  var BAR_MAX_SHARE = 0.25;

  function fitMenuBar() {
    var bar = document.querySelector('.site-header');
    if (!bar) return;
    // What stays on screen once the page has scrolled: on a phone the logo slides away first (the bar's top is negative).
    var staysOnScreen = bar.offsetHeight + (parseFloat(getComputedStyle(bar).top) || 0);
    var windowHeight = root.clientHeight || window.innerHeight;
    root.classList.toggle('bar-tall', windowHeight > 0 && staysOnScreen > windowHeight * BAR_MAX_SHARE);
  }

  function watchMenuBar() {
    fitMenuBar();
    // A turned phone, a resized window or a changed zoom. The bar itself changing size (text made bigger, a wrapped
    // row, the Appearance button's words) is seen by the observer.
    window.addEventListener('resize', fitMenuBar);
    var bar = document.querySelector('.site-header');
    if (bar && window.ResizeObserver) new ResizeObserver(fitMenuBar).observe(bar);
  }

  // ---------------------------------------------------------------------------

  function start() {
    addAppearance();
    watchMenuBar();
    wireMail();
    syncThemeColor();
    // A device that flips between light and dark (at sunset, say) changes the bar's color too.
    if (window.matchMedia) {
      var query = matchMedia('(prefers-color-scheme: dark)');
      if (query.addEventListener) query.addEventListener('change', function () { syncThemeColor(); document.dispatchEvent(new CustomEvent('afp:look-change', { detail: currentLook() })); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
