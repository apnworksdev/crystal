// The site's motion curve, for code that animates frame by frame or has to know when a
// motion has visually landed. The curve itself is set once, as --ease-out in
// styles/common/variables.css; scripts/motion.js reads it from there and hands it to these
// functions, so changing that one line changes every motion on the site. No DOM here.

/** The four numbers of a `cubic-bezier(x1, y1, x2, y2)` string, or null if it isn't one. */
export function parseCubicBezier(text) {
  const match = /cubic-bezier\(\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^)]+)\)/.exec(String(text ?? ''));
  if (!match) return null;
  const points = match.slice(1).map(Number);
  return points.every(Number.isFinite) ? points : null;
}

/**
 * The easing function of a CSS cubic-bezier: takes the share of time (0 to 1) and returns
 * the share of the way covered, exactly as the browser draws a transition on that curve.
 */
export function cubicBezier(x1, y1, x2, y2) {
  // Each coordinate is a cubic in the curve's own parameter s.
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const x = (s) => ((ax * s + bx) * s + cx) * s;
  const y = (s) => ((ay * s + by) * s + cy) * s;
  const slope = (s) => (3 * ax * s + 2 * bx) * s + cx;

  // The parameter s at which the curve reaches time t: Newton first, halving if it stalls.
  function solve(t) {
    let s = t;
    for (let i = 0; i < 8; i += 1) {
      const error = x(s) - t;
      if (Math.abs(error) < 1e-7) return s;
      const d = slope(s);
      if (Math.abs(d) < 1e-6) break;
      s -= error / d;
    }
    let low = 0;
    let high = 1;
    s = t;
    while (high - low > 1e-7) {
      if (x(s) < t) low = s;
      else high = s;
      s = (low + high) / 2;
    }
    return s;
  }

  return (t) => {
    if (!(t > 0)) return 0;
    if (t >= 1) return 1;
    return y(solve(t));
  };
}

/** The easing function for a cubic-bezier string. Falls back to `fallback` if it can't be read. */
export function easingFrom(text, fallback) {
  const points = parseCubicBezier(text) ?? parseCubicBezier(fallback);
  return points ? cubicBezier(...points) : (t) => Math.max(0, Math.min(1, t));
}

/**
 * The share of a motion's length after which it has covered `share` of the way. Motion is
 * seen to have landed well before it ends, so code that waits on it (the next page loading
 * under the cover, the archive bar opening after the header) waits only this long.
 */
export function timeToReach(ease, share) {
  let low = 0;
  let high = 1;
  while (high - low > 1e-4) {
    const mid = (low + high) / 2;
    if (ease(mid) < share) low = mid;
    else high = mid;
  }
  return high;
}

/** How much of the way counts as visually landed. */
export const LANDED_SHARE = 0.98;
