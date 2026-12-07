// The site's motion curve for scripts. It is set once, as --ease-out in
// styles/common/variables.css; this reads it from there, so scripts never keep a copy.
//
// - uiEasing(): the curve as a CSS string, for element.animate().
// - uiEase(t): the same curve as a function, for motion drawn frame by frame.
// - landedMs(ms): how long a motion of `ms` takes to visually land, for code that waits on it.

import { LANDED_SHARE, easingFrom, timeToReach } from '../lib/easing.js';

// Used only if the stylesheet hasn't loaded, so motion still has a sensible shape.
const FALLBACK = 'cubic-bezier(0.25, 0.1, 0.25, 1)';

let cachedText = '';
let cachedEase = null;
let cachedLanded = 1;

function read() {
  const text = getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || FALLBACK;
  if (text !== cachedText) {
    cachedText = text;
    cachedEase = easingFrom(text, FALLBACK);
    cachedLanded = timeToReach(cachedEase, LANDED_SHARE);
  }
  return cachedText;
}

/** The motion curve, as a CSS easing string. */
export function uiEasing() {
  return read();
}

/** The motion curve as a function: share of time (0 to 1) in, share of the way out. */
export function uiEase(t) {
  read();
  return cachedEase(t);
}

/** The moment a motion `ms` long on the curve has visually landed, in ms. */
export function landedMs(ms) {
  read();
  return ms * cachedLanded;
}
