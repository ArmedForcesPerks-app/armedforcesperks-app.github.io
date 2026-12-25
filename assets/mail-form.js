// The contact form's rules: what each choice in "What is this about?" asks for, where it goes, and
// how the visitor's words become an email that opens in their OWN email app (a mailto: link). The
// website sends nothing and stores nothing: what is typed stays in the browser until the visitor
// presses Send in their own email.
// Plain functions with no page code in them, so tests can run them (tools/site-logic/test.mjs).

/** The Suggestion Box address: the app's suggestions use it too, so one Gmail filter files them all. */
export const SUGGESTIONS_EMAIL = 'armedforcesperks+suggestions@gmail.com';
export const MAIN_EMAIL = 'armedforcesperks@gmail.com';

/** Email apps and the systems under them cut off very long links; past this we offer "copy" instead. */
export const MAX_LINK = 1800;

/**
 * The choices, in the order the dropdown shows them. `fields` are the extra boxes that choice asks for
 * (all optional), `label` and `hint` are the words over the message box. A "[AFP Suggestion]" subject
 * lets the same Gmail filter that files the app's Suggestion Box mail file these too.
 */
export const TOPICS = [
  {
    key: 'deal',
    label: 'Suggest a business or deal',
    to: SUGGESTIONS_EMAIL,
    subject: '[AFP Suggestion] Missing deal',
    type: 'Missing deal',
    fields: ['business', 'website'],
    messageLabel: 'Tell us about the business or deal',
    hint: 'The offer, who qualifies (active duty, guard and reserve, veterans, retirees, spouses, or family), how to claim it, and a link to where it is published.',
  },
  {
    key: 'wrong',
    label: "A deal is wrong or wasn’t honored",
    to: SUGGESTIONS_EMAIL,
    subject: '[AFP Suggestion] Deal fix',
    type: "Fix a deal, or a deal wasn't honored",
    fields: ['deal'],
    messageLabel: 'What went wrong?',
    hint: 'Ended, a different amount, a broken link, or a business that would not give it to you? Tell us which store or website and when. A link to the business’s current page helps a lot.',
  },
  {
    key: 'problem',
    label: 'Problem with the website or app',
    to: MAIN_EMAIL,
    subject: 'Problem with the website or app',
    type: 'Website or app problem',
    fields: ['device'],
    messageLabel: 'What happened?',
    hint: 'What were you trying to do, and what did you see instead? Your phone or computer and browser or app version help us find it.',
  },
  {
    key: 'owner',
    label: 'I own a business',
    to: MAIN_EMAIL,
    subject: 'Business listing',
    type: 'Business owner',
    fields: ['business', 'website'],
    messageLabel: 'Tell us about your military offer',
    hint: 'Listing is free. Send the offer, who qualifies, how to claim it, and a link to where it is published.',
  },
  {
    key: 'idea',
    label: 'An idea for the app',
    to: SUGGESTIONS_EMAIL,
    subject: '[AFP Suggestion] App idea',
    type: 'Idea for the app',
    fields: [],
    messageLabel: 'Your idea',
    hint: 'What would make Armed Forces Perks better for you?',
  },
  {
    key: 'other',
    label: 'Something else',
    to: SUGGESTIONS_EMAIL,
    subject: '[AFP Suggestion] Other',
    type: 'Something else',
    fields: [],
    messageLabel: 'Your message',
    hint: 'Tell us anything.',
  },
];

/** The extra boxes, with the words over each and the line each one adds to the email. */
export const FIELDS = {
  business: { label: 'Business name', line: 'Business' },
  website: { label: 'Website with the offer', line: 'Website' },
  deal: { label: 'Business or deal name', line: 'Business or deal' },
  device: { label: 'Phone or computer, and browser or app version', line: 'Device' },
};

/**
 * True when a text looks like it holds a Social Security number (123-45-6789, 123 45 6789 or 123456789) or
 * a 10-digit DoD ID number. Only used to show a gentle notice next to the boxes, the same idea as the app's
 * Suggestion Box (src/lib/suggestion.ts); a ZIP+4 (92101-1234) and a phone number with dashes are left alone.
 * Nothing is sent or stored. Written without a "lookbehind" on purpose: iPhones before iOS 16.4 can't read
 * one, and that would stop this whole page from working.
 */
const SENSITIVE_NUMBER = /(?:^|\D)(?:\d{3}-\d{2}-\d{4}|\d{3} \d{2} \d{4}|\d{9,10})(?!\d)/;
export function looksSensitive(text) {
  return SENSITIVE_NUMBER.test(String(text ?? ''));
}

const LIMITS = { first: 40, last: 40, email: 100, business: 80, website: 150, deal: 100, device: 80, message: 1500 };

/**
 * The text without half of an emoji or other two-part character. Cutting a text to a length can split
 * one, and a link with a split character can't be made (encodeURIComponent refuses it).
 */
function wellFormed(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += text[i] + text[i + 1];
        i++;
      }
    } else if (c < 0xdc00 || c > 0xdfff) {
      out += text[i];
    }
  }
  return out;
}

/** One line of text: control characters out, runs of spaces and line breaks made one space, cut to length. */
function line(value, max) {
  return wellFormed(String(value ?? ''))
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .replace(/[\ud800-\udbff]$/, '');
}

/** The message: line breaks kept (as CRLF, what email wants), other control characters out, cut to length. */
function paragraph(value, max) {
  return (
    wellFormed(String(value ?? ''))
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .trim()
      .slice(0, max)
      .replace(/[\ud800-\udbff]$/, '')
      .replace(/\n/g, '\r\n')
  );
}

/** The deal number (AFP-1234) in some text, upper-cased, or '' when there is none. */
export function dealNumberOf(text) {
  return /\bAFP-\d{4,6}\b/i.exec(String(text ?? ''))?.[0]?.toUpperCase() ?? '';
}

export function topicOf(key) {
  return TOPICS.find((t) => t.key === key) ?? null;
}

/**
 * The email for a filled-in form. `values` has topic (a TOPICS key), first, last, email, message and
 * whichever extra boxes the topic asks for. Returns { to, subject, body, href, plainHref, tooLong } or
 * null when the topic is unknown or there is no message. `href` opens the visitor's own email app with
 * everything filled in; `plainHref` has only the address and subject (for a message too long for a link).
 */
export function buildMail(values) {
  const topic = topicOf(values.topic);
  const message = paragraph(wellFormed(String(values.message ?? '')), LIMITS.message);
  if (!topic || !message) return null;

  const first = line(values.first, LIMITS.first);
  const last = line(values.last, LIMITS.last);
  const email = line(values.email, LIMITS.email);
  const lines = [`Type: ${topic.type}`];
  if (first || last) lines.push(`Name: ${[first, last].filter(Boolean).join(' ')}`);
  if (email) lines.push(`Reply to: ${email}`);
  const extras = {};
  for (const key of topic.fields) {
    extras[key] = line(values[key], LIMITS[key]);
    if (extras[key]) lines.push(`${FIELDS[key].line}: ${extras[key]}`);
  }
  // A deal number that comes along behind the scenes (the "Report a problem" link on a deal fills it in) or
  // that someone typed in the box goes in the email and its subject too, like the Deal not honored?
  // button does. The box itself asks for a name: numbers are no longer shown on the cards.
  const dealNumber = topic.fields.includes('deal') ? dealNumberOf(values.ref) || dealNumberOf(extras.deal) : '';
  if (dealNumber) lines.push(`Deal number: ${dealNumber}`);
  const body = [...lines, '', message, '', '—', 'Sent from the contact form on armedforcesperks.com'].join('\r\n');
  const subject = dealNumber ? `${topic.subject} (${dealNumber})` : topic.subject;

  const plainHref = `mailto:${topic.to}?subject=${encodeURIComponent(subject)}`;
  const href = `${plainHref}&body=${encodeURIComponent(body)}`;
  return { to: topic.to, subject, body, href, plainHref, tooLong: href.length > MAX_LINK };
}

/** Everything to paste into an email by hand (for a computer with no email app): address, subject, message. */
export function copyTextOf(mail) {
  return `To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.body.replace(/\r\n/g, '\n')}`;
}

/**
 * How much of the email link is used, and about how many more characters of message fit. Letters take
 * one place in a link, but spaces take three, line breaks six and symbols or emoji up to twelve, so the
 * count is an estimate from the message so far; `fits` is exact.
 */
export function messageRoom(values) {
  const typed = String(values.message ?? '');
  const probe = { ...values, topic: topicOf(values.topic) ? values.topic : 'other', message: typed.trim() ? typed : 'x' };
  const mail = buildMail(probe);
  const used = mail.href.length;
  const plain = wellFormed(typed).replace(/\r\n?/g, '\n');
  const ratio = plain.length >= 30 ? Math.min(3, Math.max(1.2, encodeURIComponent(plain.replace(/\n/g, '\r\n')).length / plain.length)) : 1.4;
  return { fits: used <= MAX_LINK, used, left: Math.max(0, Math.floor((MAX_LINK - used) / ratio)) };
}

/** The longest start of the message that still fits in the email link (the whole message when it all fits). */
export function fitMessage(values) {
  const text = wellFormed(String(values.message ?? '')).replace(/\r\n?/g, '\n');
  const fits = (n) => messageRoom({ ...values, message: text.slice(0, n) }).fits;
  if (fits(text.length)) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid - 1;
  }
  return wellFormed(text.slice(0, lo));
}
