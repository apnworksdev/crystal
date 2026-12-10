// The thin white scroll line, as on the studio's preview: a 1px line beside a column that
// scrolls (the News pictures, the Team portraits), shown while there is more than fits, as
// tall as the share showing and moving as it scrolls. Browsers hide or skip styled
// scrollbars (overlay scrollbars on a Mac), so it is drawn as an element of its own.
//
// The line is absolutely placed (its stylesheet sets top and left to 0); this works out
// where it goes from the boxes on screen, so it can sit outside the scrolling element and
// stay put while that scrolls.

/**
 * Places `line` beside `column`, half a --gap to its right (or `offset` px), over the visible
 * part of `scroller` (inside its padding, and under `head` when the scroller keeps a sticky
 * head at its top, as the desktop Team window does). Hides it when nothing scrolls or nothing
 * shows.
 */
export function placeScrollLine(line, scroller, column, head = null, offset = null) {
  if (!line) return;
  // The line's positioned parent: top: 0 and left: 0 are measured from its padding box.
  const parent = line.offsetParent ?? line.parentElement;
  const fits = !scroller || scroller.scrollHeight <= scroller.clientHeight + 1;
  if (fits || !column || !parent || !column.getClientRects().length) {
    line.hidden = true;
    return;
  }
  const style = getComputedStyle(scroller);
  const padTop = parseFloat(style.paddingTop) || 0;
  const frame = scroller.getBoundingClientRect();
  const inner = frame.top + scroller.clientTop;
  const headBox = head?.getClientRects().length ? head.getBoundingClientRect() : null;
  // Where the visible content starts: under the padding, or under a sticky head and the
  // padding's worth of room the content keeps below it.
  const start = headBox ? headBox.bottom + padTop : inner + padTop;
  const track = inner + scroller.clientHeight - (parseFloat(style.paddingBottom) || 0) - start;
  if (track < 1) {
    line.hidden = true;
    return;
  }
  // A hidden line has no offsetParent, so the parent is read again once it shows.
  line.hidden = false;
  const origin = line.offsetParent ?? parent;
  const box = origin.getBoundingClientRect();
  const originLeft = box.left + origin.clientLeft;
  const originTop = box.top + origin.clientTop;
  const gap = parseFloat(getComputedStyle(column).getPropertyValue('--gap')) || 10;
  const height = Math.max(12, (track * scroller.clientHeight) / scroller.scrollHeight);
  const progress = scroller.scrollTop / (scroller.scrollHeight - scroller.clientHeight);
  const top = start - originTop + (track - height) * Math.min(1, Math.max(0, progress));
  const left = column.getBoundingClientRect().right - originLeft + (offset ?? gap / 2);
  // Behaviour: where the line sits and how tall it is follow the scroll.
  line.style.height = `${Math.round(height)}px`;
  line.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

/**
 * Calls `place` (at most once a frame) whenever something inside `root` scrolls, a picture
 * in it loads, or one of `sized` changes size (opening, a phone tab showing it, a resize).
 */
export function watchScrollLine(root, sized, place) {
  let frame = 0;
  const queue = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      place();
    });
  };
  root.addEventListener('scroll', queue, { capture: true, passive: true });
  root.addEventListener('load', queue, true);
  const sizes = new ResizeObserver(queue);
  sized.forEach((element) => sizes.observe(element));
  return queue;
}
