// The contact page's form: pick what it is about, fill in a few boxes, and "Open in my email" starts an
// email in the visitor's own email app with everything filled in. Nothing is sent or stored by this
// website: the words stay in this page until the visitor presses Send in their own email. The words and
// rules are in mail-form.js.

import { buildMail, FIELDS, topicOf } from './mail-form.js';

const $ = (id) => document.getElementById(id);
const form = $('contact-form');
const topicBox = $('topic');
const messageLabel = $('message-label');
const messageHint = $('message-hint');
const fallback = $('mail-fallback');
const status = $('copy-status');
let sent = null;

/** Shows only the extra boxes the chosen topic asks for, and the words that go with it. */
function showTopic() {
  const topic = topicOf(topicBox.value);
  for (const key of Object.keys(FIELDS)) {
    const row = $(`row-${key}`);
    if (row) row.hidden = !topic?.fields.includes(key);
  }
  messageLabel.textContent = topic ? topic.messageLabel : 'Your message';
  messageHint.textContent = topic ? topic.hint : 'Pick what this is about first.';
  $('send-note').hidden = !topic;
}

function values() {
  const v = { topic: topicBox.value };
  for (const id of ['first', 'last', 'email', 'business', 'website', 'deal', 'device', 'message']) v[id] = $(id).value;
  return v;
}

function showFallback(mail, opened) {
  $('fb-title').textContent = opened ? 'Your email app should be opening' : 'Copy your message';
  $('fb-lead').textContent = mail.tooLong
    ? 'Your message is longer than an email link can carry, so your email app opens with only the address and subject. Copy the message below and paste it in.'
    : "Press Send in your email app when you're ready. If nothing opened, copy these three parts into a new email.";
  $('fb-to').textContent = mail.to;
  $('fb-subject').textContent = mail.subject;
  $('fb-body').value = mail.body.replace(/\r\n/g, '\n');
  status.textContent = '';
  fallback.hidden = false;
  fallback.scrollIntoView({ block: 'nearest' });
}

async function copy(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = `Copied the ${what}.`;
  } catch {
    // Older browsers: select the text so it can be copied by hand.
    const box = $('fb-body');
    if (what === 'message') {
      box.focus();
      box.select();
    }
    status.textContent = `Your browser wouldn't copy it for you. Select the ${what} and copy it yourself.`;
  }
}

topicBox.addEventListener('change', showTopic);

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const mail = buildMail(values());
  if (!mail) return;
  sent = mail;
  // An email link is opened through a click on a real link, so the "Before you email us" box
  // (site.js) gets its turn first. Without that script the link just opens.
  const link = document.createElement('a');
  link.href = mail.tooLong ? mail.plainHref : mail.href;
  link.hidden = true;
  document.body.append(link);
  const noticeShown = !!window.afpMailNotice;
  link.click();
  link.remove();
  // With the notice, the panel waits until the visitor says "Open my email app" (afp:mail-open below).
  if (!noticeShown) showFallback(mail, true);
});

document.addEventListener('afp:mail-open', () => {
  if (sent) showFallback(sent, true);
});

$('copy-to').addEventListener('click', () => copy($('fb-to').textContent, 'address'));
$('copy-subject').addEventListener('click', () => copy($('fb-subject').textContent, 'subject'));
$('copy-body').addEventListener('click', () => copy($('fb-body').value, 'message'));

form.hidden = false;
showTopic();
