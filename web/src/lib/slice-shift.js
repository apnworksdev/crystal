// Slice shift: the one picture effect on the site, as on the studio's build (their Figma
// effect, with its design-panel values). The picture is cut into upright strips; each strip
// shows the picture moved sideways along the cut, by half a strip per strip from the middle,
// so the two sides of each cut slide past each other while straight edges stay straight.
// Each cut is a short cross-fade. The split is still, as on their build: sound doesn't move it.
// One difference: the strips scale with the picture (600px on a 1440px frame), where theirs
// are always 600px and a phone saw no cut at all. No DOM here: the WebGL and SVG versions
// (scripts/slice-shift.js) share these numbers.

/** The studio's values, drawn on a 1440px wide frame: strips 600px wide, cuts 100px soft. */
export const DESIGN_WIDTH = 1440;
export const STRIP = 600 / DESIGN_WIDTH;
export const SOFT = 100 / DESIGN_WIDTH;
/** How far each strip moves from the one beside it, as a share of a strip. */
export const SHIFT = 0.5;
/**
 * The strips across a picture, as shares of its width (0 to 1): where each starts, how wide
 * it is, and how far it moves the picture inside it (to the right is positive). The middle
 * strip is centred and stays put; strip n moves by n × shift × STRIP. The outer strips run
 * past the edges; whatever is drawn there is cut off.
 */
export function strips() {
  const reach = Math.ceil((0.5 - STRIP / 2) / STRIP);
  const list = [];
  for (let n = -reach; n <= reach; n += 1) {
    list.push({ n, x: 0.5 + (n - 0.5) * STRIP, width: STRIP, dx: n * SHIFT * STRIP });
  }
  return list;
}
