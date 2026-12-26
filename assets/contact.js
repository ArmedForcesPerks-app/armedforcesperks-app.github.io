// The contact page's form: pick what it is about, fill in a few boxes, and "Open in my email" starts an
// email in the visitor's own email app with everything filled in. "Copy my message" is for a computer
// with no email app set up. Nothing is sent or stored by this website: the words stay in this page until
// the visitor presses Send in their own email. The words and rules are in mail-form.js.
//
// A link from a deal's "Report a problem" button fills in the topic and the deal's name (?topic=wrong&deal=...)
// and carries the deal's number behind the scenes (&ref=AFP-1234), so it ends up in the email without anyone
// having to look it up.

import { buildMail, copyTextOf, dealNumberOf, FIELDS, fitMessage, looksSensitive, messageRoom, topicOf } from './mail-form.js';

const $ = (id) => document.getElementById(id);
const form = $('contact-form');
const topicBox = $('topic');
const messageBox = $('message');
const messageLabel = $('message-label');
const messageHint = $('message-hint');
const counter = $('message-count');
const limitNote = $('limit-note');
const sensitiveNote = $('sensitive-note');
// The same words the app's Suggestion Box uses.
const SENSITIVE_NOTICE = 'That looks like it could be an ID number. Please remove any SSN, DoD ID, or other personal numbers before you send.';
// The boxes where someone might paste an ID number (names and the email box can hold long numbers legitimately).
const WATCHED = ['message', 'business', 'website', 'deal', 'device'];
const fallback = $('mail-fallback');
const copyStatus = $('copy-status');
const formStatus = $('form-status');
const FIELD_IDS = ['first', 'last', 'email', 'business', 'website', 'deal', 'device', 'message'];
let sent = null;
// What a deal's link filled in: the box shows the name; the number goes along only while that name stays.
let dealRef = '';
let prefilledDeal = '';
// The last values that fit in an email link, so a box that would push it over can be put back.
const lastGood = {};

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
  $('copy-to-address').textContent = topic ? topic.to : 'armedforcesperks@gmail.com';
  checkRoom(null);
}

function values() {
  const v = { topic: topicBox.value };
  for (const id of FIELD_IDS) v[id] = $(id).value;
  v.ref = dealRef && $('deal').value.trim() === prefilledDeal ? dealRef : '';
  return v;
}

function remember() {
  for (const id of FIELD_IDS) lastGood[id] = $(id).value;
}

/**
 * Keeps everything typed inside what an email link can carry (Windows email apps and phones cut off a
 * link much longer than this), so nothing arrives cut off. The counter says about how many more
 * characters of message fit; the box stops there. A paste that is too long is cut at the limit. A name or
 * address box that would push it over is put back as it was.
 */
function checkRoom(changed) {
  let v = values();
  let room = messageRoom(v);
  let note = '';
  if (!room.fits) {
    if (changed && changed !== messageBox && changed.id in lastGood) {
      changed.value = lastGood[changed.id];
    } else {
      messageBox.value = fitMessage(v);
    }
    v = values();
    room = messageRoom(v);
    note =
      "That’s the most an email link can hold, so your whole message arrives. Need more room? Email us directly (the address is below) and write as much as you like.";
  } else if (room.left === 0) {
    note = "That’s the most an email link can hold.";
  }
  remember();
  sensitiveNote.textContent = WATCHED.some((id) => looksSensitive($(id).value)) ? SENSITIVE_NOTICE : '';
  counter.textContent = room.left === 0 ? 'No characters left' : `About ${room.left} characters left`;
  limitNote.textContent = note;
}

function showFallback(mail, opened) {
  $('fb-title').textContent = opened ? 'Your email app should be opening' : 'Copy your message';
  $('fb-lead').textContent = mail.tooLong
    ? 'Your message is longer than an email link can carry, so your email app opens with only the address and subject. Copy the message below and paste it in.'
    : opened
      ? "Press Send in your email app when you’re ready. If nothing opened, copy these three parts into a new email."
      : 'Copy these three parts into a new email, then press Send there.';
  $('fb-to').textContent = mail.to;
  $('fb-subject').textContent = mail.subject;
  $('fb-body').value = mail.body.replace(/\r\n/g, '\n');
  copyStatus.textContent = '';
  fallback.hidden = false;
  fallback.scrollIntoView({ block: 'nearest' });
}

/** Puts text on the clipboard. Returns false when the browser won't. */
async function toClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function copy(text, what) {
  if (await toClipboard(text)) {
    copyStatus.textContent = `Copied the ${what}.`;
    return;
  }
  // Older browsers: select the text so it can be copied by hand.
  if (what === 'message') {
    const box = $('fb-body');
    box.focus();
    box.select();
  }
  copyStatus.textContent = `Your browser wouldn’t copy it for you. Select the ${what} and copy it yourself.`;
}

// A link from a deal fills in the topic and the deal's name.
function prefill() {
  const p = new URLSearchParams(location.search);
  const topic = p.get('topic');
  if (topic && topicOf(topic)) topicBox.value = topic;
  const deal = (p.get('deal') || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (deal) {
    $('deal').value = deal;
    prefilledDeal = deal;
    dealRef = dealNumberOf(p.get('ref'));
  }
}

topicBox.addEventListener('change', showTopic);
for (const id of FIELD_IDS) $(id).addEventListener('input', (e) => checkRoom(e.target));

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const mail = buildMail(values());
  if (!mail) return;
  sent = mail;
  formStatus.textContent = '';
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

// For a computer with no email app set up: the whole email as text, to paste into any email.
$('copy-message').addEventListener('click', async () => {
  const mail = buildMail(values());
  if (!mail) {
    formStatus.textContent = topicBox.value ? 'Write your message first, then press Copy my message.' : 'Pick what this is about and write your message first.';
    (topicBox.value ? messageBox : topicBox).focus();
    return;
  }
  sent = mail;
  if (await toClipboard(copyTextOf(mail))) {
    formStatus.textContent = `Copied. Paste it into a new email to ${mail.to}. Please leave out anything from the list above.`;
  } else {
    formStatus.textContent = "Your browser wouldn’t copy it for you. Copy it from the box below.";
    showFallback(mail, false);
  }
});

$('copy-to').addEventListener('click', () => copy($('fb-to').textContent, 'address'));
$('copy-subject').addEventListener('click', () => copy($('fb-subject').textContent, 'subject'));
$('copy-body').addEventListener('click', () => copy($('fb-body').value, 'message'));

prefill();
form.hidden = false;
showTopic();
if (location.hash === '#suggestion-box' || topicBox.value) {
  // Coming from a deal: the form is the point of the page, so start at it.
  $('suggestion-box').scrollIntoView();
}
