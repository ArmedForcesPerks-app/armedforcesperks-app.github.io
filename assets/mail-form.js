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
    hint: 'The offer, who qualifies (active duty, guard and reserve, veterans, retirees, spouses or family), how to claim it, and a link to where it is published.',
  },
  {
    key: 'wrong',
    label: "A deal is wrong or wasn't honored",
    to: SUGGESTIONS_EMAIL,
    subject: '[AFP Suggestion] Deal fix',
    type: "Fix a deal, or a deal wasn't honored",
    fields: ['deal'],
    messageLabel: 'What went wrong?',
    hint: 'Ended, a different amount, a broken link, or a business that would not give it to you? Tell us which store or website and when. A link to the business\'s current page helps a lot.',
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
  deal: { label: 'Deal name or number (like AFP-1234)', line: 'Deal' },
  device: { label: 'Phone or computer, and browser or app version', line: 'Device' },
};

const LIMITS = { first: 60, last: 60, email: 120, business: 120, website: 200, deal: 120, device: 120, message: 3000 };

/** One line of text: control characters out, runs of spaces and line breaks made one space, cut to length. */
function line(value, max) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** The message: line breaks kept (as CRLF, what email wants), other control characters out, cut to length. */
function paragraph(value, max) {
  return (
    String(value ?? '')
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .trim()
      .slice(0, max)
      .replace(/\n/g, '\r\n')
  );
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
  const message = paragraph(values.message, LIMITS.message);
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
  const body = [...lines, '', message, '', '—', 'Sent from the contact form on armedforcesperks.com'].join('\r\n');

  // A deal number in the box goes in the subject too, like the Deal not honored? button does.
  const dealNumber = /\bAFP-\d{4,}\b/i.exec(extras.deal ?? '')?.[0]?.toUpperCase();
  const subject = dealNumber ? `${topic.subject} (${dealNumber})` : topic.subject;

  const plainHref = `mailto:${topic.to}?subject=${encodeURIComponent(subject)}`;
  const href = `${plainHref}&body=${encodeURIComponent(body)}`;
  return { to: topic.to, subject, body, href, plainHref, tooLong: href.length > MAX_LINK };
}
