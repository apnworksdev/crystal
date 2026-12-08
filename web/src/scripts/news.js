// News panel in the header. It opens only with About, beside it, as on the studio's
// preview, and has its own close: closing News leaves About open. Closing About folds
// News away with it. Nothing opens it on its own.
// The header persists across page transitions, so the panel is wired up once.
// The stories sit side by side on a carousel (Embla, loaded when the panel first opens):
// a finger or the mouse drags them along and they snap to the nearest, a sideways scroll on
// a trackpad does the same, and the arrows slide to the next or previous one. Up and down
// on the pictures scrolls within the story. The window size follows the first picture of
// the current story only.
//
// It never shows on a project page, where the header is the player. Its width moves the
// header, so it announces its motion (crystal:menu-motion) for pages that follow the
// header, such as the Work list, which is pushed aside like it is by the menu.
import { placeScrollLine, watchScrollLine } from './scroll-line.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let panel = null;
let index = 0;
// The carousel, while the panel is open, and its loading promise.
let carousel = null;
let carouselLoading = null;
// True while News is open because About opened it.
let openedWithAbout = false;
// Counts closes, so a close that was taken back (About reopened mid-close) never ends a later one.
let closeTurn = 0;

function onProject() {
  return document.body.dataset.page === 'project';
}

/** Lets pages that follow the header (the Work list) move with it. */
function announceMotion() {
  document.dispatchEvent(new CustomEvent('crystal:menu-motion'));
}


/** Sizes the window to the first picture of the shown item. */
function applyRatio(target, itemIndex) {
  const frame = target.querySelector(`.news-panel__image[data-news-item="${itemIndex}"]`);
  const ratio = parseFloat(frame?.dataset.newsRatio || '');
  if (Number.isFinite(ratio) && ratio > 0) {
    target.style.setProperty('--news-ratio', String(ratio));
  }
}

/**
 * Loads every picture in the panel now. Only the first starts out eager; the rest were lazy,
 * and Safari on the iPhone never loads a lazy picture that sits hidden inside a scrolling
 * box once it is shown, so the next or previous item came up empty. There are only a few,
 * so they all load as soon as the panel opens. Setting the srcset again (or the src) makes a
 * picture that had already been put off start loading now.
 */
function loadAllPictures(target) {
  target.querySelectorAll('img').forEach((image) => {
    if (image.loading === 'eager' && (image.complete || image.currentSrc)) return;
    image.loading = 'eager';
    if (image.complete && image.naturalWidth) return;
    const srcset = image.getAttribute('srcset');
    if (srcset) image.setAttribute('srcset', srcset);
    else if (image.getAttribute('src')) image.setAttribute('src', image.getAttribute('src'));
  });
}

/** The thin white line beside the pictures (scroll-line.js): the current story's pictures
    scroll inside its frame. */
function placeNewsLine(target = panel) {
  const frame = target?.querySelector(`.news-panel__image[data-news-item="${target.dataset.newsIndex || 0}"]`);
  placeScrollLine(target?.querySelector('[data-news-scroll]'), frame?.querySelector('[data-news-photos]'), frame);
}

/**
 * Makes story `next` the current one: its title shows, the window takes its first picture's
 * shape and its pictures start at the top. The carousel calls this as it settles on a story;
 * anything else asks the carousel to go there (or, before it has loaded, just records it).
 */
function show(target, next) {
  const items = target.querySelectorAll('.news-panel__item-title');
  const count = items.length;
  if (!count) return;
  const current = ((next % count) + count) % count;
  const changed = String(current) !== target.dataset.newsIndex;
  target.dataset.newsIndex = String(current);
  if (target === panel) index = current;
  items.forEach((title) => {
    title.hidden = Number(title.dataset.newsItem) !== current;
  });
  // The other stories stay on the track beside it, out of reach for keyboards and screen readers.
  target.querySelectorAll('.news-panel__image').forEach((frame) => {
    frame.inert = Number(frame.dataset.newsItem) !== current;
  });
  applyRatio(target, current);
  if (changed) {
    const photos = target.querySelector(`.news-panel__image[data-news-item="${current}"] [data-news-photos]`);
    if (photos) photos.scrollTop = 0;
  }
  if (target === panel && carousel && carousel.selectedScrollSnap() !== current) {
    carousel.scrollTo(current, reducedMotion.matches);
  }
  loadAllPictures(target);
  placeNewsLine(target);
}

/** Moves one story along: the carousel slides there (round from the last to the first). */
function step(target, by) {
  if (target === panel && carousel) {
    if (by > 0) carousel.scrollNext(reducedMotion.matches);
    else carousel.scrollPrev(reducedMotion.matches);
    return;
  }
  show(target, Number(target.dataset.newsIndex || 0) + by);
}

/**
 * Starts the carousel once the panel shows. Embla (and its trackpad plugin) is fetched the
 * first time, so pages that never open News never load it; the home carousel shares it.
 */
function startCarousel() {
  const target = panel;
  if (!target || carousel || carouselLoading) return;
  const viewport = target.querySelector('[data-news-viewport]');
  if (!viewport || target.querySelectorAll('.news-panel__image').length < 2) return;
  carouselLoading = Promise.all([import('embla-carousel'), import('embla-carousel-wheel-gestures')])
    .then(([{ default: EmblaCarousel }, { WheelGesturesPlugin }]) => {
      if (target !== panel || target.hidden || carousel) return;
      carousel = EmblaCarousel(viewport, { loop: true, startIndex: index }, [WheelGesturesPlugin()]);
      carousel.on('select', () => show(target, carousel.selectedScrollSnap()));
    })
    .catch(() => {})
    .finally(() => {
      carouselLoading = null;
    });
}

/** Takes the carousel down when the panel closes (it is started again on the next open). */
function stopCarousel() {
  carousel?.destroy();
  carousel = null;
}

function reveal(animate) {
  const header = panel?.closest('.site-header');
  if (!header || !panel.isConnected) return;
  closeTurn += 1;
  panel.hidden = false;
  panel.inert = false;
  show(panel, index);
  header.setAttribute('data-news', '');
  startCarousel();
  if (animate && !reducedMotion.matches) {
    // Starts folded into the header row, then opens.
    header.setAttribute('data-news-closing', '');
    panel.offsetWidth;
    header.removeAttribute('data-news-closing');
  } else {
    header.removeAttribute('data-news-closing');
  }
  announceMotion();
}

function finishClose() {
  closeTurn += 1;
  const header = panel?.closest('.site-header');
  header?.removeAttribute('data-news');
  header?.removeAttribute('data-news-closing');
  header?.removeAttribute('data-news-folding');
  if (panel) {
    panel.hidden = true;
    panel.inert = true;
  }
  stopCarousel();
  openedWithAbout = false;
}

function close() {
  const header = panel?.closest('.site-header');
  if (!header || !panel || panel.hidden) return;
  openedWithAbout = false;
  if (reducedMotion.matches) {
    finishClose();
    return;
  }
  header.setAttribute('data-news-closing', '');
  announceMotion();
  const turn = ++closeTurn;
  // It folds down, then narrows back into the header row. The narrowing ends it.
  let done = false;
  const end = (event) => {
    if (done || (event && (event.target !== panel || event.propertyName !== '--news-open'))) return;
    done = true;
    panel.removeEventListener('transitionend', end);
    // Opened again while it was closing (or closed again since): leave it to that.
    if (turn === closeTurn && header.hasAttribute('data-news-closing')) finishClose();
  };
  panel.addEventListener('transitionend', end);
  // Fallback for a background tab, which never runs the transitions.
  const grow = parseFloat(getComputedStyle(header).getPropertyValue('--grow-duration')) * 1000 || 500;
  window.setTimeout(end, grow * 2 + 100);
}

/**
 * Desktop About closing: News folds up and down with it but keeps its width, so the two
 * become one strip. header.js then puts it away (hideNewsNow) as the strip turns back into
 * the menu row.
 */
export function closeNewsFolding() {
  const header = panel?.closest('.site-header');
  if (!header || !panel || panel.hidden) return;
  // Already closing on its own x: let that finish rather than widening it back out.
  if (header.hasAttribute('data-news-closing')) return;
  openedWithAbout = false;
  header.setAttribute('data-news-folding', '');
  header.setAttribute('data-news-closing', '');
  announceMotion();
}

function isFolding() {
  return Boolean(panel?.closest('.site-header')?.hasAttribute('data-news-folding'));
}

/** About opened: News opens beside it, with About's motion, and closes with it later. */
export function openNewsWithAbout() {
  if (!panel || onProject()) return;
  // Reopened while a fold was still in progress: start from closed.
  if (isFolding()) finishClose();
  openedWithAbout = true;
  if (!panel.hidden) {
    // Phone: About reopened while News was still closing with it. Open it back out from where
    // it is; otherwise the close finished under About and its News tab came up empty.
    const header = panel.closest('.site-header');
    if (header?.hasAttribute('data-news-closing')) {
      closeTurn += 1;
      header.removeAttribute('data-news-closing');
      announceMotion();
    }
    return;
  }
  reveal(true);
}

/** About is closing: fold news only if it was opened with About. */
export function closeNewsWithAbout() {
  // Folded with About's desktop close but not yet handed back (a page link, or About
  // dismissed mid-fold): put it away now, so it never stays behind as a folded strip.
  if (isFolding()) {
    hideNewsNow();
    return;
  }
  if (!openedWithAbout || !panel || panel.hidden) {
    openedWithAbout = false;
    return;
  }
  close();
}

/** Closes the panel at once, without its motion (menu on phone, and similar). */
export function hideNewsNow() {
  if (!panel || panel.hidden) return;
  finishClose();
}

/** Closes the panel, as its close button does. */
export function dismissNews() {
  if (!panel || panel.hidden) return;
  close();
}

function onClick(event) {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('[data-news-close]')) close();
}

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('[data-news-step]');
  const target = button?.closest('.news-panel');
  if (!target) return;
  step(target, Math.sign(Number(button.dataset.newsStep)));
});

function onKeyDown(event) {
  if (event.key !== 'Escape' || !panel || panel.hidden) return;
  // About owns Escape while it is open; news stays until its own close.
  if (panel.closest('.site-header')?.hasAttribute('data-about')) return;
  close();
}

/** A project page puts the panel away at once: it is never shown there. */
function syncToPage() {
  if (panel && onProject() && !panel.hidden) finishClose();
}

/** Runs after each page setup. The first call on a new header wires it up. */
export function setUpNews() {
  const found = document.querySelector('[data-news-panel]');
  if (found && found === panel) {
    syncToPage();
    return;
  }
  if (!found) return;
  stopCarousel();
  panel = found;
  index = 0;
  openedWithAbout = false;
  applyRatio(panel, 0);
  panel.addEventListener('click', onClick);
  // The scroll line follows a scroll, a picture loading and the panel changing size.
  watchScrollLine(panel, [...panel.querySelectorAll('.news-panel__body, .news-panel__image')], () => placeNewsLine());
}

document.addEventListener('keydown', onKeyDown);
