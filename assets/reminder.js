// "Remind me": a small calendar file (.ics) with the last day of a deal, so a visitor can add it to
// their own calendar on a phone or a computer. It works like the app's Remind me (src/lib/reminder.ts):
// an all-day event on the deal's last day, the same title and notes. The file is made in the browser and
// handed to the visitor as a download. Nothing is sent anywhere and nothing is stored.
//
// The pure functions come first (tests run them in Node: tools/site-logic/test.mjs); the one function
// that hands the file to the browser is at the bottom.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NOTE = 'Added from the Armed Forces Perks website. Offers can change, so check the official page before you buy.';
const HOST = 'armedforcesperks.com';

/** YYYYMMDD of a date made in UTC. */
function ymd(date) {
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`;
}

/**
 * What a reminder says, or null when the deal has no usable last day. The last day is an all-day event:
 * it starts that day and ends the next (how calendar files write "just that day").
 */
export function reminderParts(deal) {
  const m = deal.expires ? ISO_DATE.exec(deal.expires) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const start = new Date(Date.UTC(y, mo - 1, d));
  // Made-up dates such as February 31 roll over into the next month: not a real day.
  if (start.getUTCFullYear() !== y || start.getUTCMonth() !== mo - 1 || start.getUTCDate() !== d) return null;
  const end = new Date(Date.UTC(y, mo - 1, d + 1));
  let link = '';
  if (typeof deal.sourceUrl === 'string' && deal.sourceUrl.startsWith('https://')) {
    try {
      link = new URL(deal.sourceUrl).href;
    } catch {
      link = '';
    }
  }
  const notes = [String(deal.summary ?? '').trim(), link ? `Official page: ${link}` : '', NOTE].filter(Boolean).join('\n\n');
  const title = `Deal ends: ${String(deal.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)}`;
  return { title, notes, link, start: ymd(start), end: ymd(end) };
}

/** True when Remind me can be offered: the deal has a last day and it hasn't passed (today is YYYY-MM-DD). */
export function canRemind(deal, today) {
  return reminderParts(deal) !== null && deal.expires >= today;
}

/** Calendar files escape backslashes, semicolons, commas and line breaks in text. */
function escapeText(text) {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

/** A calendar line is at most 75 bytes; a longer one continues on the next line, which starts with a space. */
export function fold(line) {
  const enc = new TextEncoder();
  const lines = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    // The continuation lines carry a leading space, which counts too.
    const room = lines.length === 0 ? 75 : 74;
    if (bytes + size > room) {
      lines.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  lines.push(current);
  return lines.map((l, i) => (i === 0 ? l : ` ${l}`)).join('\r\n');
}

/** The calendar file for a deal's last day, or null when there is none. `now` is only for the stamp (and tests). */
export function reminderIcs(deal, now = new Date()) {
  const p = reminderParts(deal);
  if (!p) return null;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const id = String(deal.id ?? 'deal').replace(/[^A-Za-z0-9-]/g, '').toLowerCase() || 'deal';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Armed Forces Perks//Website//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${id}-${p.start}@${HOST}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${p.start}`,
    `DTEND;VALUE=DATE:${p.end}`,
    `SUMMARY:${escapeText(p.title)}`,
    `DESCRIPTION:${escapeText(p.notes)}`,
    p.link ? `URL:${p.link}` : '',
    // Shows as free time, so it doesn't block a calendar like a meeting would.
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(p.title)}`,
    // 15 hours before the day starts: 9 in the morning the day before.
    'TRIGGER:-PT15H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** A file name from the business's name, like deal-ends-wild-adventures.ics. */
export function reminderFileName(deal) {
  const slug = String(deal.name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return `deal-ends-${slug || 'reminder'}.ics`;
}

/** Hands the visitor the calendar file as a download. Returns false when the deal has no last day. */
export function downloadReminder(deal) {
  const ics = reminderIcs(deal);
  if (!ics) return false;
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = reminderFileName(deal);
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
