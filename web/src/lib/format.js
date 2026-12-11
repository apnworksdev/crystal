import { toHTML } from '@portabletext/to-html';

/** Rich text from Sanity as HTML. Links are escaped and checked by the renderer. */
export const richTextToHtml = (blocks) => (blocks?.length ? toHTML(blocks) : '');

// The Work filters, one flat list, in this order. The values are what the Studio saves on each
// project, so they stay as they were when a label changes (Trailer became Trailers); only
// a new category gets a new value. studio/schemaTypes/project.js has the same list.
export const CATEGORIES = [
  { value: 'trailer', label: 'Trailers' },
  { value: 'advertisement', label: 'Advertising' },
  { value: 'games', label: 'Gaming' },
  { value: 'music', label: 'Music' },
  { value: 'music-supervision', label: 'Music Supervision' },
  { value: 'sound-design', label: 'Sound Design' },
  { value: 'mix', label: 'Mix' },
];

/**
 * The product page's Buy: an email to the studio with the item's name in the subject, so
 * Crystal can answer with materials, sizing and availability. Without an email address it
 * falls back to the product's shop link, if there is one.
 */
export function buyHref(email, name, shopUrl = '') {
  const address = String(email ?? '').trim();
  if (address) return `mailto:${address}?subject=${encodeURIComponent(`Merch: ${String(name ?? '').trim()}`)}`;
  return shopUrl || '';
}

/** A price as written in the Studio. A bare number gets a dollar sign: "15" reads "$15". */
export function formatPrice(value) {
  const text = String(value ?? '').trim();
  return /^\d/.test(text) ? `$${text}` : text;
}

/**
 * Credits are written one per line in the Studio, as "Role: Name". Each becomes a row of two
 * columns, split at the first colon. A line without one is a name with no role.
 */
export function creditRows(blocks) {
  return (blocks ?? [])
    .map((block) => (block?.children ?? []).map((child) => child?.text ?? '').join(''))
    .map((text) => {
      const at = text.indexOf(':');
      return at > 0
        ? { label: text.slice(0, at).trim(), value: text.slice(at + 1).trim() }
        : { label: '', value: text.trim() };
    })
    .filter((row) => row.label || row.value);
}

// The player's time: mm:ss (01:12), or h:mm:ss for a video an hour or longer.
// `length` is the video's duration, so a long video keeps its hours column from the start
// instead of the time growing wider partway through.
export function formatPlayerTime(seconds, length = 0) {
  const t = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(t / 3600);
  const minutes = Math.floor(t / 60) % 60;
  const secs = String(t % 60).padStart(2, '0');
  if (hours || (Number.isFinite(length) && length >= 3600)) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${secs}`;
  }
  return `${String(minutes).padStart(2, '0')}:${secs}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A Sanity date (2026-12-10) as the legal pages write it: 10 December 2026. Anything else gives ''. */
export function formatLongDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!match) return '';
  const [, year, month, day] = match;
  const name = MONTHS[Number(month) - 1];
  return name ? `${Number(day)} ${name} ${year}` : '';
}
