// "How much did you save?": the app's savings sheet (src/components/savings-sheet.tsx) as a
// dialog. "I used this" on a deal opens it to add an entry, and the Saved page opens it to edit
// one. Amounts are checked with the app's own rules (parseAmount in savings-lib.js), and the
// entry is kept only in this browser (store.js).
//
// The form never goes anywhere: the page handles it with JavaScript and stops the browser from
// submitting it (the site's security policy blocks form submissions anyway).

import { icon } from './icons.js';
import { amountText, formatMoney, parseAmount } from './savings-lib.js';
import { el } from './ui.js';

const ERROR = 'Enter an amount like 12.50';
const TIP = 'Tip: if the price was $140 and you paid $98, you saved $42.';
const REFUSED = "Couldn’t save it. This browser isn’t letting the site store anything.";

let ui = null;
let current = null;

function build() {
  const input = el('input', {
    id: 'sheet-amount',
    class: 'amount-input',
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'done',
    placeholder: '0.00',
    maxlength: '10',
  });
  const ui_ = {
    title: el('h2', { class: 'sheet-title', id: 'sheet-title' }),
    subtitle: el('p', { class: 'sheet-sub', id: 'sheet-sub' }),
    input,
    box: el('div', { class: 'amount-box' }, el('span', { class: 'amount-cur', 'aria-hidden': 'true', text: '$' }), input),
    tip: el('p', { class: 'sheet-small', id: 'sheet-tip', text: TIP }),
    // Always in the page, so screen readers hear the error when it appears.
    error: el('p', { class: 'sheet-small sheet-error', id: 'sheet-error', 'aria-live': 'polite' }),
    cancel: el('button', { type: 'button', class: 'btn btn-secondary' }, 'Cancel'),
    submit: el('button', { type: 'submit', class: 'btn btn-primary' }),
  };
  const form = el(
    'form',
    { class: 'sheet-form', novalidate: true },
    el('label', { class: 'visually-hidden', for: 'sheet-amount', text: 'Amount you saved, in dollars' }),
    ui_.box,
    ui_.error,
    ui_.tip,
    el('div', { class: 'sheet-buttons' }, ui_.cancel, ui_.submit),
  );
  ui_.dialog = el(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'sheet-title', 'aria-describedby': 'sheet-sub' },
    el(
      'div',
      { class: 'sheet-body' },
      ui_.title,
      ui_.subtitle,
      form,
      el('p', { class: 'sheet-small sheet-privacy' }, icon('policy'), 'Saved in this browser only. Never sent anywhere.'),
    ),
  );

  // Digits, a point and commas only, up to 10 characters, like the app's amount box.
  input.addEventListener('input', () => {
    const clean = input.value.replace(/[^0-9.,]/g, '').slice(0, 10);
    if (clean !== input.value) input.value = clean;
    update();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const cents = parseAmount(input.value);
    if (cents === null || !current) return;
    const done = current.onSubmit({ cents, date: current.initial?.date ?? current.today, note: current.initial?.note ?? '' });
    if (done === false) {
      ui.error.textContent = REFUSED;
      return;
    }
    close(cents);
  });
  ui_.cancel.addEventListener('click', () => close(null));
  // Escape key: close the same way as Cancel.
  ui_.dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close(null);
  });
  // A click on the dimmed area around the box closes it, like tapping outside the app's sheet.
  // Only when the press also started there, so selecting the amount by dragging never closes it.
  let downOutside = false;
  ui_.dialog.addEventListener('pointerdown', (e) => {
    downOutside = e.target === ui_.dialog;
  });
  ui_.dialog.addEventListener('click', (e) => {
    if (e.target === ui_.dialog && downOutside) close(null);
    downOutside = false;
  });
  document.body.append(ui_.dialog);
  return ui_;
}

function update() {
  const text = ui.input.value;
  const cents = parseAmount(text);
  const showError = text.trim() !== '' && cents === null;
  const verb = current?.initial ? 'Save' : 'Add';
  ui.submit.textContent = cents ? `${verb} ${formatMoney(cents)}` : verb;
  ui.submit.disabled = !cents;
  ui.error.textContent = showError ? ERROR : '';
  ui.tip.hidden = showError;
  ui.box.classList.toggle('invalid', showError);
  if (showError) ui.input.setAttribute('aria-invalid', 'true');
  else ui.input.removeAttribute('aria-invalid');
  ui.input.setAttribute('aria-describedby', showError ? 'sheet-error' : 'sheet-tip');
}

function close(cents) {
  if (!current) return;
  const { returnFocus, onClose } = current;
  current = null;
  ui.dialog.close();
  if (returnFocus?.isConnected) returnFocus.focus();
  onClose?.(cents);
}

/**
 * Opens the dialog.
 * opts: { title, subtitle, initial (an entry, when editing), today, onSubmit(draft) -> false if it
 * couldn't be saved, onClose(cents or null) }
 */
export function openSavingsDialog(opts) {
  ui ??= build();
  if (current) close(null);
  current = { ...opts, returnFocus: document.activeElement };
  ui.title.textContent = opts.title;
  ui.subtitle.textContent = opts.subtitle;
  ui.input.value = opts.initial ? amountText(opts.initial.cents) : '';
  update();
  ui.dialog.showModal();
  ui.input.focus();
  // Editing: select the old amount so typing replaces it.
  if (opts.initial) ui.input.select();
}
