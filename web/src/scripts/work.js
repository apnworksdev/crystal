// Work page: stack or list. The list filters by category and swaps the still on hover.
// The list is endless both ways: copies of the rows sit above and below the real ones,
// and the list opens on the real ones in the middle. Scrolling never moves the position by
// script while it runs: on a phone that stops the momentum dead. Once it has stopped, it
// goes back towards the middle by whole sets of rows, which looks exactly the same. Only
// the rows scroll; the still and the column bar above them stay put.

import { leftSlug } from './cover.js';
import { closeNav, glideFrom, headerGlideMs, settleHeaderPlace, startAfterPaint } from './header.js';

const VIEW_KEY = 'work-view';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// The phone layout, as in the stylesheets.
const phoneQuery = matchMedia('(max-width: 48rem), (max-height: 30rem) and (pointer: coarse)');
let list;

function stillImage() {
  return list?.querySelector('[data-work-still]');
}

// The project the still shows: clicking or tapping the still opens it, and it plays.
let stillHref = '';

// Desktop: the row whose picture the still shows keeps the hover look (data-shown), so it is
// clear which row the picture belongs to once the pointer has left the list. The phone marks
// its current row instead (data-current).
let shownRow = null;

function markShown(row) {
  if (row === shownRow) return;
  shownRow?.removeAttribute('data-shown');
  shownRow = phoneQuery.matches ? null : row;
  shownRow?.setAttribute('data-shown', '');
}

/** The row for `href` that is on screen, or the real one if none is. */
function visibleRowFor(href) {
  const rowsEl = rowsElement();
  if (!rowsEl || !href) return null;
  const view = (scrollBox() ?? rowsEl).getBoundingClientRect();
  const all = [...rowsEl.querySelectorAll('[data-work-row]')].filter(
    (row) => !row.hidden && row.getAttribute('href') === href,
  );
  return (
    all.find((row) => {
      const box = row.getBoundingClientRect();
      return box.bottom > view.top && box.top < view.bottom;
    }) ?? all.find((row) => !row.parentElement.hasAttribute('data-work-copy')) ?? null
  );
}

function showStill(src, href, row = null) {
  if (href) stillHref = href;
  if (row) markShown(row);
  const image = stillImage();
  if (!image || !src || image.getAttribute('src') === src) return;
  image.removeAttribute('srcset');
  image.src = src;
}

function originalRows() {
  return [...list.querySelectorAll('li:not([data-work-copy]) > [data-work-row]')];
}

// How far a scroll can run each way before it reaches the copies' end: more than a fast
// fling on a phone covers, so a fling never hits the end.
const LOOP_REACH = 9000;
// A pause in scroll events this long means it has stopped. Only a guess, for browsers with no
// scrollend (Safari before 26): a trackpad or finger resting mid-scroll pauses too, and moving
// the list then read as a jump. With scrollend it is only a late safety net.
const LOOP_PAUSE_MS = 'onscrollend' in window ? 1000 : 140;
// The height of one set of rows, and the scroll position with the real rows at the top.
let period = 0;
let home = 0;
let loopTimer = 0;
// A finger is on the rows. Moving the scroll under it read as the list jumping.
let touching = false;

/** The list of rows (the li items). */
function rowsElement() {
  return list?.querySelector('.work-list__rows');
}

/** The box that scrolls around the list. */
function scrollBox() {
  return list?.querySelector('[data-work-scroll]');
}


/** Repeats the visible rows above and below the real ones. Copies are skipped by screen readers and Tab. */
function fillLoop({ keepPlace = false } = {}) {
  endLight();
  const rowsEl = rowsElement();
  const box = scrollBox();
  // Where the rows were within a set, to land on the same row after a rebuild.
  const place = keepPlace && period > 0 && box ? (((box.scrollTop - home) % period) + period) % period : 0;
  period = 0;
  home = 0;
  if (!rowsEl || !box) return;
  rowsEl.querySelectorAll('[data-work-copy]').forEach((copy) => copy.remove());
  // Only the rows the filter shows are repeated. A hidden row measures 0 from the top, so
  // a set measured from it came out short and the copies drifted out of step.
  const items = originalRows()
    .filter((row) => !row.hidden)
    .map((row) => row.parentElement);
  if (!items.length) return;
  const makeSet = () => {
    const fragment = document.createDocumentFragment();
    items.forEach((item) => {
      const copy = item.cloneNode(true);
      copy.setAttribute('data-work-copy', '');
      copy.setAttribute('aria-hidden', 'true');
      copy.querySelector('a')?.setAttribute('tabindex', '-1');
      copy.querySelector('[data-shown]')?.removeAttribute('data-shown');
      fragment.append(copy);
    });
    return fragment;
  };
  // One copy below first, to measure a set.
  rowsEl.append(makeSet());
  const firstCopy = rowsEl.querySelector('[data-work-copy]');
  period = firstCopy ? firstCopy.offsetTop - items[0].offsetTop : 0;
  if (period <= 0) return;
  const screen = box.clientHeight || window.innerHeight;
  const sets = Math.min(200, Math.ceil((LOOP_REACH + screen) / period));
  for (let set = 1; set < sets; set += 1) rowsEl.append(makeSet());
  const above = document.createDocumentFragment();
  for (let set = 0; set < sets; set += 1) above.append(makeSet());
  rowsEl.prepend(above);
  home = period * sets;
  box.scrollTop = home + place;
  lastScrollTop = box.scrollTop;
  currentRow?.removeAttribute('data-current');
  currentRow = null;
  followCurrentRow();
  // The marked row may have been a copy that is gone now, or a row the filter hid.
  if (stillHref && (!shownRow?.isConnected || shownRow.hidden)) markShown(visibleRowFor(stillHref));
}

/* ---------- Phone: the current row ----------

   There is no hover on a phone. The row on the line just under the still is the current
   one: it is marked, and the still shows its picture. The rows snap to that line.
   The mark follows the finger (the client's notes): as soon as a swipe up has moved a few
   pixels, the next row, the one coming to the line, is current, instead of the old row
   staying marked while it slides away under the picture. */

let currentRow = null;
let currentFrame = 0;
let lastScrollTop = 0;
// How far a swipe up moves before the next row takes the mark.
const FOLLOW_PX = 4;

function markCurrent(row) {
  if (row === currentRow) return;
  currentRow?.removeAttribute('data-current');
  currentRow = row;
  row.setAttribute('data-current', '');
  showStill(row.dataset.still, row.getAttribute('href'));
  warmNeighbours(row);
}

function followCurrentRow() {
  currentFrame = 0;
  // While rows are set aside (light), their places read 0: wait for them to come back.
  if (!list?.isConnected || list.hidden || light || !phoneQuery.matches) return;
  const rowsEl = rowsElement();
  if (!rowsEl) return;
  // The shown rows, top to bottom (hidden ones measure 0, so they are left out).
  const shown = [...rowsEl.children].filter((item) => !item.hidden && item.firstElementChild?.hasAttribute('data-work-row'));
  if (!shown.length) return;
  const base = shown[0].offsetTop;
  // The line, a few pixels into the first row under the still.
  const scrollTop = scrollBox()?.scrollTop ?? 0;
  const line = scrollTop + 6;
  let low = 0;
  let high = shown.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (shown[mid].offsetTop - base <= line) low = mid;
    else high = mid - 1;
  }
  // Moving on through the list: the row coming up to the line takes the mark at once.
  const onward = scrollTop > lastScrollTop;
  lastScrollTop = scrollTop;
  if (onward && low < shown.length - 1 && line - (shown[low].offsetTop - base) > 6 + FOLLOW_PX) low += 1;
  const row = shown[low].firstElementChild;
  if (row?.hasAttribute('data-work-row')) markCurrent(row);
}

function followCurrentRowSoon() {
  if (!currentFrame && phoneQuery.matches) currentFrame = requestAnimationFrame(followCurrentRow);
}

/** Back towards the real rows by whole sets, once the scroll has stopped. Nothing moves on screen. */
function recentre() {
  const rowsEl = scrollBox();
  if (!rowsEl || period <= 0 || list.hidden) return;
  // A finger resting on the rows sends no scroll events, which looked like a stop: wait for
  // it to lift (touchend runs this again).
  if (touching) return;
  const away = rowsEl.scrollTop - home;
  const sets = away > 0 ? Math.floor(away / period) : Math.ceil(away / period);
  if (!sets) return;
  endLight();
  rowsEl.scrollTop -= sets * period;
  // The same rows by another copy: not a swipe, so the mark's direction starts over here.
  lastScrollTop = rowsEl.scrollTop;
  // A row being brought to the line is the same row a few sets back now.
  if (pick) pick.top -= sets * period;
  // Same rows on screen, but other copies: the mark follows to the one in view.
  if (shownRow && stillHref) markShown(visibleRowFor(stillHref));
}

function onListScroll(event) {
  if (!list?.isConnected || list.hidden || document.body.dataset.workView !== 'list') return;
  if (event.target !== scrollBox()) return;
  // Scrolling while the far rows are set aside would run into the gap they left. Setting
  // them aside sends a scroll event of its own, at the same place: that one is ignored.
  if (light && Math.abs(event.target.scrollTop - light.top) >= 1) endLight();
  followPointerSoon();
  followCurrentRowSoon();
  window.clearTimeout(loopTimer);
  loopTimer = window.setTimeout(recentre, LOOP_PAUSE_MS);
}

function onListScrollEnd(event) {
  if (!list?.isConnected || event.target !== scrollBox()) return;
  window.clearTimeout(loopTimer);
  recentre();
}

/* ---------- Wheel over the still and the column bar ----------

   They do not scroll, so a wheel over them moves the rows from here. The rows snap
   (project-list.css), and a snapping box puts every scroll made from script straight back on
   its row: a trackpad's few pixels a step did nothing, then a bigger one lurched a whole row.
   While the wheel runs the snapping is off; once it stops, the rows glide to the nearest row
   and it comes back on, as a scroll over the rows themselves ends. */

let wheelTimer = 0;
let wheelBox = null;
// The glide to the nearest row under way, so a stale end never puts snapping back mid-wheel.
let landing = null;
const WHEEL_PAUSE_MS = 120;
const WHEEL_LAND_MS = 450;

function snapBack(rowsEl) {
  window.clearTimeout(wheelTimer);
  wheelTimer = 0;
  landing = null;
  if (wheelBox === rowsEl) wheelBox = null;
  rowsEl.style.scrollSnapType = '';
}

/** The scroll position that puts the nearest row on the snap line, or null. */
function nearestRowTop(rowsEl) {
  const items = [...(rowsElement()?.children ?? [])].filter(
    (item) => !item.hidden && !item.hasAttribute('data-work-spacer') && item.style.display !== 'none',
  );
  if (!items.length) return null;
  const pad = parseFloat(getComputedStyle(rowsEl).scrollPaddingTop) || 0;
  const base = items[0].offsetTop;
  const padTop = parseFloat(getComputedStyle(rowsElement()).paddingTop) || 0;
  // Where each row's snap position is, in the scroll (rows are in order).
  const place = (item) => padTop + item.offsetTop - base - pad;
  const now = rowsEl.scrollTop;
  let low = 0;
  let high = items.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (place(items[mid]) <= now) low = mid;
    else high = mid - 1;
  }
  const before = place(items[low]);
  const after = items[low + 1] ? place(items[low + 1]) : before;
  return now - before <= after - now ? before : after;
}

function landWheel(rowsEl) {
  wheelTimer = 0;
  if (!rowsEl.isConnected) return snapBack(rowsEl);
  const target = nearestRowTop(rowsEl);
  if (target === null || Math.abs(target - rowsEl.scrollTop) < 1 || reducedMotion.matches) {
    if (target !== null) rowsEl.scrollTop = target;
    snapBack(rowsEl);
    return;
  }
  const glide = {};
  landing = glide;
  rowsEl.scrollTo({ top: target, behavior: 'smooth' });
  // Snapping comes back once it has landed. A timer too: scrollend may never come.
  const done = () => {
    rowsEl.removeEventListener('scrollend', done);
    if (landing === glide) snapBack(rowsEl);
  };
  rowsEl.addEventListener('scrollend', done);
  wheelTimer = window.setTimeout(done, WHEEL_LAND_MS);
}

function onListWheel(event) {
  if (!list?.isConnected || list.hidden || document.body.dataset.workView !== 'list') return;
  const rowsEl = scrollBox();
  if (!rowsEl || !(event.target instanceof Node) || !list.contains(event.target) || rowsEl.contains(event.target)) return;
  if (event.target instanceof Element && event.target.closest('.work-list__filters')) return;
  const line = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rowsEl.clientHeight : 1;
  wheelBox = rowsEl;
  landing = null;
  rowsEl.style.scrollSnapType = 'none';
  rowsEl.scrollTop += event.deltaY * line;
  window.clearTimeout(wheelTimer);
  wheelTimer = window.setTimeout(() => landWheel(rowsEl), WHEEL_PAUSE_MS);
}

function applyFilter(value) {
  const rows = originalRows();
  let count = 0;
  rows.forEach((row) => {
    const categories = (row.dataset.categories || '').split(' ').filter(Boolean);
    const show = !value || value === 'all' || categories.includes(value);
    row.hidden = !show;
    // The list item too: an empty one still took a gap, so filtered rows were spaced unevenly.
    row.parentElement.hidden = !show;
    if (!show) return;
    count += 1;
    const index = row.querySelector('[data-index]');
    if (index) index.textContent = String(count).padStart(3, '0');
  });

  const empty = list.querySelector('[data-work-empty]');
  if (empty) empty.hidden = count > 0;

  list.querySelectorAll('[data-filter]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.filter === (value || 'all')));
  });

  const first = rows.find((row) => !row.hidden);
  if (first) showStill(first.dataset.still, first.getAttribute('href'));
  fillLoop();
  if (first) markShown(visibleRowFor(first.getAttribute('href')));
}

function syncInset() {
  if (document.body.dataset.workView !== 'list') return;
  const header = document.querySelector('.site-header');
  if (!header) return;
  // About lies over the page and makes the header full size. The list stays where it is.
  if (header.hasAttribute('data-about')) return;

  // The + sits 1px from the Index bar. Ceil would round the edge and the gap
  // together, so a fractional header edge opens a gap of anywhere from 1px to 2px.
  const right = header.getBoundingClientRect().right;
  // Runs every frame while the menu moves. Writing the same value still restyles the list.
  // Set on the list itself: on the root it restyled the whole page every frame.
  const inset = `${right + 1}px`;
  const style = list?.style;
  if (style && style.getPropertyValue('--work-list-inset') !== inset) style.setProperty('--work-list-inset', inset);
}

/* ---------- Light while the header moves ----------

   The list repeats its rows thousands of pixels each way, and moving it sideways makes the
   browser lay out every one of them again, every frame. Safari could not keep up, so the
   menu seemed to open with no motion. While the header moves, only the rows on or near the
   screen stay in the layout; the rest are set aside and an empty spacer row takes their
   exact place, so nothing on screen moves. Setting them aside takes one long frame, so it is done when a
   finger or the pointer goes down on the header, before anything moves. They stay aside
   while the menu is open and come back once it has closed, or on any scroll. */

let light = null;
// Rows kept either side of the screen while light, in screens.
const LIGHT_MARGIN = 0.5;
// Set aside on a press that never became a click: put back after this long.
const LIGHT_IDLE_MS = 1500;

function menuOpen() {
  const header = document.querySelector('.site-header');
  return Boolean(header?.hasAttribute('data-open') && !header.hasAttribute('data-closing'));
}

/** Puts the rows back unless the header is moving or the menu is open. */
function settleLight() {
  if (!light || followFrame || menuOpen()) return;
  endLight();
}

function lighten() {
  if (light || !list?.isConnected || list.hidden || document.body.dataset.workView !== 'list') return;
  const listEl = rowsElement();
  const rowsEl = scrollBox();
  const items = listEl && rowsEl ? [...listEl.children] : [];
  if (items.length < 60) return;
  const padTop = parseFloat(getComputedStyle(listEl).paddingTop) || 0;
  const gap = parseFloat(getComputedStyle(listEl).rowGap) || 0;
  const base = items[0].offsetTop;
  const view = rowsEl.clientHeight;
  const top = rowsEl.scrollTop;
  const from = top - view * LIGHT_MARGIN;
  const to = top + view * (1 + LIGHT_MARGIN);
  // Where each row sits in the scroll, from the top of the padding.
  const place = (item) => padTop + item.offsetTop - base;
  const first = items.findIndex((item) => place(item) + item.offsetHeight >= from);
  if (first < 0) return;
  let last = first;
  while (last + 1 < items.length && place(items[last + 1]) <= to) last += 1;
  const end = items[items.length - 1];
  const above = items[first].offsetTop - base;
  const below = end.offsetTop + end.offsetHeight - (items[last].offsetTop + items[last].offsetHeight);
  if (above < 1 && below < 1) return;
  // One empty row of the same height stands in for each run of rows set aside. (Padding on
  // the list instead made Chrome lose the scroll position.) The gap between rows is part of
  // what they took up, and the spacer brings one gap of its own.
  const spacer = (height) => {
    const item = document.createElement('li');
    item.setAttribute('aria-hidden', 'true');
    item.setAttribute('data-work-spacer', '');
    item.style.height = `${Math.max(0, height)}px`;
    return item;
  };
  const spacers = [];
  // Scroll anchoring would follow a row that is set aside and move the list.
  rowsEl.style.overflowAnchor = 'none';
  const aside = items.filter((item, index) => index < first || index > last);
  aside.forEach((item) => {
    item.style.display = 'none';
  });
  if (above >= 1) {
    spacers.push(spacer(above - gap));
    items[first].before(spacers[spacers.length - 1]);
  }
  if (below >= 1) {
    spacers.push(spacer(below - gap));
    items[last].after(spacers[spacers.length - 1]);
  }
  if (Math.abs(rowsEl.scrollTop - top) >= 1) rowsEl.scrollTop = top;
  light = { rowsEl, aside, spacers, top, timer: window.setTimeout(settleLight, LIGHT_IDLE_MS) };
}

function endLight() {
  if (!light) return;
  const { rowsEl, aside, spacers, timer } = light;
  light = null;
  window.clearTimeout(timer);
  const now = rowsEl.scrollTop;
  spacers.forEach((item) => item.remove());
  aside.forEach((item) => {
    item.style.display = '';
  });
  // The spacers stood in for the rows exactly, so the place is kept as it is now.
  if (rowsEl.isConnected && Math.abs(rowsEl.scrollTop - now) >= 1) rowsEl.scrollTop = now;
  rowsEl.style.overflowAnchor = '';
}

// The list starts 1px right of the header. While the menu grows or folds, the list moves
// with it frame by frame, so the two read as one movement.
let followFrame = 0;
let followUntil = 0;

/** `moving`: the header is about to move (crystal:menu-motion), so the list goes light. */
function followHeader(moving = false) {
  if (document.body.dataset.workView !== 'list') return;
  if (moving === true) lighten();
  followUntil = performance.now() + 1200;
  if (followFrame) return;
  const tick = (now) => {
    syncInset();
    const going = now < followUntil && document.body.dataset.workView === 'list';
    followFrame = going ? requestAnimationFrame(tick) : 0;
    if (!going) settleLight();
  };
  followFrame = requestAnimationFrame(tick);
}

function finishFiltersClose() {
  const filters = list?.querySelector('.work-list__filters');
  const panel = list?.querySelector('[data-filters-panel]');
  const openButton = list?.querySelector('[data-filters-open]');
  const closeButton = list?.querySelector('[data-filters-close]');
  if (!filters || !panel || filters.hasAttribute('data-open')) return;
  panel.hidden = true;
  panel.style.transition = '';
  panel.style.removeProperty('--bubble');
  releaseFilters(panel);
  filters.removeAttribute('data-closing');
  if (openButton) openButton.hidden = false;
  if (closeButton) closeButton.hidden = true;
}

/**
 * Each filter's box grows to its own full width, as the menu's links do (project-list.css).
 * Measured at its natural size, labels and both insets, every time the panel opens, so it
 * follows the font and the labels.
 */
function measureFilters(panel) {
  panel.querySelectorAll('.work-list__filter').forEach((filter) => {
    // Only properties that never transition, so a fold still running (reopened mid-close)
    // turns back from where it is instead of snapping shut.
    filter.style.cssText += ';width:max-content;height:auto;padding-inline:var(--gap)';
    const width = filter.getBoundingClientRect().width;
    ['width', 'height', 'padding-inline'].forEach((name) => filter.style.removeProperty(name));
    filter.style.setProperty('--full', `${width}px`);
  });
}

/**
 * Holds each filter's --bubble where it is right now, with no transition, before the open or
 * closed state changes. Turning a registered property back from the stylesheet alone gets
 * stuck (as the header's links do), so the fold stayed open and snapped shut at the end.
 */
function pinFilters(panel) {
  const boxes = [...panel.querySelectorAll('.work-list__filter')];
  const values = boxes.map((box) => getComputedStyle(box).getPropertyValue('--bubble').trim() || '0');
  boxes.forEach((box, index) => {
    box.getAnimations().forEach((animation) => {
      if (animation.transitionProperty === '--bubble') animation.cancel();
    });
    box.style.setProperty('transition-property', 'color');
    box.style.setProperty('--bubble', values[index]);
  });
  return boxes;
}

/** Hands the filters back to the stylesheet's transitions, heading for `target` if given. */
function releaseFilters(panel, target) {
  panel.querySelectorAll('.work-list__filter').forEach((box) => {
    box.style.removeProperty('transition-property');
    if (target === undefined) box.style.removeProperty('--bubble');
    else box.style.setProperty('--bubble', target);
  });
}

function setFiltersOpen(open) {
  const filters = list?.querySelector('.work-list__filters');
  const panel = list?.querySelector('[data-filters-panel]');
  const openButton = list?.querySelector('[data-filters-open]');
  const closeButton = list?.querySelector('[data-filters-close]');
  if (!filters || !panel || !openButton || !closeButton) return;

  const shown = filters.hasAttribute('data-open');
  if (open === shown && !filters.hasAttribute('data-closing')) return;

  if (reducedMotion.matches) {
    filters.removeAttribute('data-open');
    filters.removeAttribute('data-closing');
    panel.hidden = !open;
    panel.style.removeProperty('--bubble');
    releaseFilters(panel);
    // The boxes' widths come from --full, with reduced motion too.
    if (open) measureFilters(panel);
    openButton.hidden = open;
    closeButton.hidden = !open;
    return;
  }

  if (open) {
    openButton.hidden = true;
    closeButton.hidden = false;
    panel.hidden = false;
    panel.getAnimations().forEach((animation) => animation.cancel());
    // Pin before data-open. Reversing --bubble from the stylesheet gets stuck.
    panel.style.transition = 'none';
    panel.style.setProperty('--bubble', '0');
    const reopening = filters.hasAttribute('data-closing');
    if (reopening) pinFilters(panel);
    measureFilters(panel);
    filters.removeAttribute('data-closing');
    // The lines need one frame of their folded style after leaving display:none, or they
    // land open with no motion.
    panel.offsetHeight;
    filters.setAttribute('data-open', '');
    panel.offsetHeight;
    panel.style.transition = '';
    panel.style.removeProperty('--bubble');
    // Reopened mid-fold: each box turns back from where it is, to full size.
    if (reopening) releaseFilters(panel, '1');
    return;
  }

  const current = getComputedStyle(panel).getPropertyValue('--bubble').trim() || '0';
  panel.getAnimations().forEach((animation) => animation.cancel());
  panel.style.transition = 'none';
  panel.style.setProperty('--bubble', current);
  pinFilters(panel);
  filters.setAttribute('data-closing', '');
  filters.removeAttribute('data-open');
  panel.offsetHeight;
  panel.style.transition = '';
  panel.style.setProperty('--bubble', '0');
  releaseFilters(panel, '0');
  if (parseFloat(current) === 0) finishFiltersClose();
}

function setView(view) {
  const reel = document.querySelector('[data-reel]');
  if (!list || !reel) return;

  const isList = view === 'list';
  endLight();
  // Close while the current view's menu layout is still in effect.
  if (isList || document.body.dataset.workView === 'list') closeNav();
  list.hidden = !isList;
  reel.hidden = isList;
  if (isList) document.body.dataset.workView = 'list';
  else delete document.body.dataset.workView;
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.view === (isList ? 'list' : 'reel')));
  });

  try {
    sessionStorage.setItem(VIEW_KEY, isList ? 'list' : 'reel');
  } catch {
    // Storage can be blocked. The view still switches for this page.
  }

  if (!isList) return;
  setFiltersOpen(false);
  syncInset();
  fillLoop();
}

// Switching between the stack and the list: the page content fades out, changes, and
// fades back in on the same curve as a page change (page.js).
let switching = null;
// The new view fades in as a page does (page.js).
const FADE_IN_MS = 700;
const FADE_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)';

function shownView() {
  return document.body.dataset.workView === 'list' ? 'list' : 'reel';
}

function switchView(view) {
  const content = document.querySelector('main');
  if (reducedMotion.matches || !content) {
    switching = null;
    setView(view);
    return;
  }
  // Each fade starts from where the last one left the content, so a quick change of mind
  // never flashes it back to full first.
  const from = Number(getComputedStyle(content).opacity);
  content.getAnimations().forEach((animation) => animation.cancel());
  if (view === shownView()) {
    // Back to the view still on screen before the other one came in: it just fades back.
    switching = null;
    content.animate([{ opacity: from }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    return;
  }
  const generation = (switching = { view });
  const out = content.animate([{ opacity: from }, { opacity: 0 }], {
    duration: 160,
    easing: 'ease-in',
    fill: 'forwards',
  });
  Promise.race([out.finished.catch(() => {}), new Promise((resolve) => window.setTimeout(resolve, 240))]).then(() => {
    if (switching !== generation || !content.isConnected) return;
    // Phone: both views dock the header at the bottom, so it stays put. Should a view ever
    // place it elsewhere, it glides there and the new view comes with it as one block.
    const header = document.querySelector('.site-header');
    const before = header?.getBoundingClientRect().top;
    setView(view);
    window.scrollTo(0, 0);
    out.cancel();
    settleHeaderPlace(header);
    const after = header?.getBoundingClientRect().top;
    const ms = headerGlideMs(header);
    if (header && Math.abs(before - after) > 1) {
      glideFrom(header, 0, before - after, ms);
      glideFrom(content, 0, before - after, ms);
    }
    // On an even curve: on the expo-out the view was most of the way in on its first frame.
    // Held with the glide (startAfterPaint), so the view fades in as it starts to move.
    startAfterPaint(content.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_IN_MS, easing: FADE_EASING }));
    switching = null;
  });
}

/** Phone: Filters sits in the bottom row right after Stack and List (project-list.css), so it
 *  needs their width. offsetWidth ignores their slide in, so it is the settled width. */
function placePhoneFilters() {
  const filters = list?.querySelector('.work-list__filters');
  const views = document.querySelector('[data-work-views]');
  if (!filters || !views) return;
  filters.style.setProperty('--views-w', `${views.offsetWidth}px`);
}

export function setUpWork() {
  switching = null;
  cancelPick();
  touching = false;
  window.clearTimeout(wheelTimer);
  wheelTimer = 0;
  wheelBox = null;
  landing = null;
  currentRow = null;
  stillHref = '';
  cancelAnimationFrame(currentFrame);
  currentFrame = 0;
  lastScrollTop = 0;
  endLight();
  list = document.querySelector('[data-work-list]');
  if (!list) {
    delete document.body.dataset.workView;
    return;
  }

  let stored = 'reel';
  try {
    stored = sessionStorage.getItem(VIEW_KEY) || 'reel';
  } catch {
    // Keep the reel.
  }
  shownRow = null;
  setView(stored === 'list' ? 'list' : 'reel');
  syncInset();
  placePhoneFilters();
  document.fonts?.ready.then(placePhoneFilters);
  restoreRow();
  // The still starts on the first row.
  if (!shownRow) {
    const first = originalRows().find((row) => !row.hidden);
    if (first) showStill(first.dataset.still, first.getAttribute('href'), visibleRowFor(first.getAttribute('href')));
  }
}

document.addEventListener('click', (event) => {
  if (!list?.isConnected) return;

  const viewButton = event.target.closest('[data-view]');
  if (viewButton) {
    // While a switch is fading out, it is the view being shown: a quick List then Stack used
    // to drop the second tap (Stack was still showing) and land on the list.
    const current = switching?.view ?? shownView();
    if (viewButton.dataset.view !== current) switchView(viewButton.dataset.view);
    return;
  }

  // Any click can open or close the menu (outside it closes it), so follow the header.
  followHeader();

  if (event.target.closest('[data-filters-open]')) {
    setFiltersOpen(true);
    return;
  }

  if (event.target.closest('[data-filters-close]')) {
    setFiltersOpen(false);
    return;
  }

  const filter = event.target.closest('[data-filter]');
  if (filter && list.contains(filter)) {
    applyFilter(filter.dataset.filter);
    return;
  }

  if (!event.target.closest('.work-list__filters')) setFiltersOpen(false);
});

/* ---------- Phone: tap a row to bring it to the line ----------

   On a phone the row on the line under the still is the current one. Tapping another row
   scrolls it up to the line first (it becomes current and the still shows it); tapping the
   current row opens the project. Window capture runs before the page router's own click. */

// A tapped row on its way to the line: where it lands, and the check that it did.
let pick = null;

/** The visitor scrolled on their own: a tapped row no longer pulls the list back to it. */
function cancelPick() {
  if (!pick) return;
  window.clearTimeout(pick.timer);
  pick = null;
}

window.addEventListener(
  'click',
  (event) => {
    if (!phoneQuery.matches || !list?.isConnected || list.hidden || document.body.dataset.workView !== 'list') return;
    const row = event.target instanceof Element ? event.target.closest('[data-work-row]') : null;
    const listEl = rowsElement();
    const rowsEl = scrollBox();
    if (!row || !listEl || !rowsEl || !listEl.contains(row) || row === currentRow) return;
    event.preventDefault();
    event.stopPropagation();
    const first = [...listEl.children].find((item) => !item.hidden);
    if (!first) return;
    // The line sits at the top of the rows (followCurrentRow), so the row's own place is the target.
    const top = row.parentElement.offsetTop - first.offsetTop;
    rowsEl.scrollTo({ top, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    // A snapping list can drop a smooth scroll: land it once it should have arrived. Not if
    // the visitor scrolled meanwhile (cancelPick): the list used to jump back to this row
    // after they had moved on.
    cancelPick();
    const landing = { top, timer: 0 };
    landing.timer = window.setTimeout(() => {
      if (pick !== landing) return;
      pick = null;
      if (rowsEl.isConnected && Math.abs(rowsEl.scrollTop - landing.top) > 1) rowsEl.scrollTo({ top: landing.top, behavior: 'auto' });
      followCurrentRow();
    }, 700);
    pick = landing;
  },
  true,
);

/** Points the shared still at the project about to open, so the cover starts there. */
function armListStill(row) {
  if (!row) return;
  showStill(row.dataset.still, row.getAttribute('href'), row);
  rememberRow(row);
}

/* ---------- Back from a project ----------

   Closing a project opened from the list comes back to the list where it was, on the row
   that was opened and with the same filter, instead of the top of the list. It is kept in
   sessionStorage, not only in this module: preview mode changes pages with full loads, which
   start this file over. */

const RETURN_KEY = 'crystal-work-return';

/** @type {{ href: string, filter: string, place: number } | null} */
let returnTo = null;
// The page the last page change left from.
let leftFrom = '';
document.addEventListener('astro:before-preparation', (event) => {
  leftFrom = event.from?.pathname ?? '';
});

function rememberRow(row) {
  const rowsEl = scrollBox();
  if (!rowsEl || period <= 0) return;
  returnTo = {
    href: row.getAttribute('href') || '',
    filter: list.querySelector('[data-filter][aria-pressed="true"]')?.dataset.filter || 'all',
    // Where the rows were within a set: the same rows show at the same place in any set.
    place: (((rowsEl.scrollTop - home) % period) + period) % period,
  };
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify(returnTo));
  } catch {
    // Storage can be blocked: the router keeps returnTo in memory anyway.
  }
}

/** The row to come back to, from memory or, after a full page load, from storage. */
function takeReturn() {
  let stored = null;
  try {
    stored = JSON.parse(sessionStorage.getItem(RETURN_KEY) || 'null');
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    stored = null;
  }
  const back = returnTo ?? stored;
  returnTo = null;
  return back;
}

/** After setup: back on the list from the project it opened, put the list back as it was. */
function restoreRow() {
  const back = takeReturn();
  // Only straight back from that project: the router says where it left from; after a full
  // page load (preview mode) the project marked itself as it closed (cover.js).
  const from = leftFrom || (leftSlug() ? `/projects/${leftSlug()}` : '');
  if (!back || from !== back.href || document.body.dataset.workView !== 'list') return;
  if (back.filter !== 'all') applyFilter(back.filter);
  const rowsEl = scrollBox();
  if (!rowsEl || period <= 0) return;
  rowsEl.scrollTop = home + back.place;
  lastScrollTop = rowsEl.scrollTop;
  const row = originalRows().find((candidate) => candidate.getAttribute('href') === back.href);
  if (row) showStill(row.dataset.still, back.href, visibleRowFor(back.href));
}

document.addEventListener('click', (event) => {
  if (!list?.isConnected || list.hidden) return;
  const row = event.target.closest?.('[data-work-row]');
  if (!row || row.hidden || !list.contains(row)) return;
  armListStill(row);
}, true);

// The still only changes once its file has arrived, so on a first pass down the list it
// lagged behind the pointer. The rows around the hovered one start loading ahead of time.
const warmed = new Set();
const WARM_AROUND = 3;

function warmNeighbours(row) {
  const rows = [...list.querySelectorAll('[data-work-row]:not([hidden])')];
  const at = rows.indexOf(row);
  if (at < 0) return;
  rows.slice(Math.max(0, at - WARM_AROUND), at + WARM_AROUND + 1).forEach((near) => {
    const src = near.dataset.still;
    if (!src || warmed.has(src)) return;
    warmed.add(src);
    const image = new Image();
    image.decoding = 'async';
    image.src = src;
  });
}

/* Desktop: the rows scrolling under a pointer that stays still. Browsers send no pointerover
   then, so the still stayed on the row the pointer first touched (the client's notes). Each
   frame of a scroll, the row now under the pointer shows instead. */
let pointerAt = null;
let pointerFrame = 0;

document.addEventListener(
  'pointermove',
  (event) => {
    pointerAt = event.pointerType === 'mouse' ? { x: event.clientX, y: event.clientY } : null;
  },
  { passive: true },
);
// A wheel says where the pointer is too, so the rows follow it even when it has not moved
// since the page opened (it can rest over the list from before the list appeared).
document.addEventListener(
  'wheel',
  (event) => {
    pointerAt = { x: event.clientX, y: event.clientY };
  },
  { passive: true },
);
document.documentElement.addEventListener('pointerleave', () => {
  pointerAt = null;
});

function followPointerSoon() {
  if (pointerFrame || !pointerAt || phoneQuery.matches) return;
  pointerFrame = requestAnimationFrame(() => {
    pointerFrame = 0;
    if (!pointerAt || !list?.isConnected || list.hidden) return;
    const row = document.elementFromPoint(pointerAt.x, pointerAt.y)?.closest?.('[data-work-row]');
    if (!row || row.hidden || !list.contains(row)) return;
    showStill(row.dataset.still, row.getAttribute('href'), row);
    warmNeighbours(row);
  });
}

document.addEventListener('pointerover', (event) => {
  if (!list?.isConnected || list.hidden || phoneQuery.matches) return;
  const row = event.target.closest?.('[data-work-row]');
  if (!row || row.hidden || !list.contains(row)) return;
  showStill(row.dataset.still, row.getAttribute('href'), row);
  warmNeighbours(row);
});

document.addEventListener('focusin', (event) => {
  if (!list?.isConnected || list.hidden) return;
  const row = event.target.closest?.('[data-work-row]');
  if (!row || row.hidden || !list.contains(row)) return;
  showStill(row.dataset.still, row.getAttribute('href'), row);
});

let fillTimer = 0;
let fillWidth = window.innerWidth;
window.addEventListener('resize', () => {
  syncInset();
  placePhoneFilters();
  // A phone's address bar changes the height alone while scrolling. Rebuilding then would
  // move the rows under the finger, and the copies already reach far past the screen.
  if (window.innerWidth === fillWidth) return;
  fillWidth = window.innerWidth;
  window.clearTimeout(fillTimer);
  fillTimer = window.setTimeout(() => {
    if (list?.isConnected && !list.hidden) fillLoop({ keepPlace: true });
  }, 150);
});
// The visitor's own hand on the rows: a finger, a wheel, a press (the scrollbar) or a key.
function onListInput(event) {
  if (!list?.isConnected || !(event.target instanceof Node) || !scrollBox()?.contains(event.target)) return;
  cancelPick();
  // Scrolling over the rows themselves again: the browser's own snapping takes over.
  if (wheelBox) snapBack(wheelBox);
  if (event.type === 'touchstart') touching = true;
}

function onListTouchEnd() {
  if (!touching) return;
  touching = false;
  // The scroll may have stopped while the finger rested: catch up now, or after its fling.
  window.clearTimeout(loopTimer);
  loopTimer = window.setTimeout(recentre, LOOP_PAUSE_MS);
}

['touchstart', 'wheel', 'pointerdown', 'keydown'].forEach((type) => {
  document.addEventListener(type, onListInput, { capture: true, passive: true });
});
document.addEventListener('touchend', onListTouchEnd, { capture: true, passive: true });
document.addEventListener('touchcancel', onListTouchEnd, { capture: true, passive: true });

// Scroll does not bubble, so the rows' own scrolling is caught on the way down.
document.addEventListener('scroll', onListScroll, { capture: true, passive: true });
document.addEventListener('scrollend', onListScrollEnd, { capture: true, passive: true });
document.addEventListener('wheel', onListWheel, { passive: true });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && list?.isConnected) followHeader();
});

document.addEventListener('transitionend', (event) => {
  if (event.propertyName !== '--bubble') return;
  syncInset();
  if (event.target === list?.querySelector('[data-filters-panel]')) finishFiltersClose();
});

document.addEventListener('crystal:menu-motion', () => followHeader(true));
// A press on the header usually opens or closes something there: get light before it moves.
document.addEventListener('pointerdown', (event) => {
  if (!list?.isConnected || !(event.target instanceof Element)) return;
  if (event.target.closest('.site-header')) lighten();
}, { passive: true });

// The still is the project's thumbnail: a click or tap on it opens that project, which plays
// on arrival. It goes through the row's own link, so the page change is the usual one.
document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element) || !list?.isConnected || !stillHref) return;
  if (!event.target.closest('[data-work-still-frame]')) return;
  const row = originalRows().find((candidate) => candidate.getAttribute('href') === stillHref);
  row?.click();
});
