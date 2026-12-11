// Open and closed state for the site header. Listeners stay on document so they
// survive page transitions. setUpHeader runs again after each swap.

import { collapseArchive, reopenArchiveBar } from './archive.js';
import { closeNewsWithAbout, dismissNews, hideNewsNow, openNewsWithAbout } from './news.js';
import { clearFooterReveal, footerIsRaised, homeFooterTop, lowerFooter, raiseFooter } from './footer-reveal.js';
import { landedMs, uiEase, uiEasing } from './motion.js';
import { placeScrollLine, watchScrollLine } from './scroll-line.js';
import { pinProductMorph, productMenuClosed, productMenuOpening } from './product.js';
// Dragging the bottom edge of the About, Team and News windows (wires itself up once).
import './box-resize.js';

let navOpen = false;
let aboutOpen = false;
let closeTimer = 0;
let titleTimer = 0;
let menuIdleTimer = 0;
// Phone only: the column folds itself away after a while. On desktop the menu stays open.
// 3s was short enough to close under someone still reading it.
const MENU_IDLE_MS = 6000;
// After it folds by itself, a tap this soon was meant for the menu, not for the page under it.
const IDLE_TAP_GUARD_MS = 1000;
let idleClosedAt = -Infinity;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Same query as the phone blocks in the stylesheets.
const phone = matchMedia('(max-width: 48rem), (max-height: 30rem) and (pointer: coarse)');
// Pages whose phone header is docked at the bottom. Same list as header.css.
const DOCKED_BOTTOM =
  ":is(:has([data-roulette]), :has([data-merch-reel]), [data-page='product'], :has([data-reel]))";
const SECTION_MS = 180;

const NAV = [
  ['Work', '/work'],
  ['Awards', '/awards'],
  ['Archive', '/archive'],
  ['Merch', '/merch'],
];
const NAV_HREFS = NAV.map(([, href]) => href);

function navLinks(header) {
  return header.querySelectorAll('.site-header__links .site-header__link');
}

/** Closed, the section links are out of reach. Only the links: List, Stack and Buy sit in
    the same list and stay usable while the menu is closed. */
function setLinksInert(header, inert) {
  header.querySelector('.site-header__links')?.removeAttribute('inert');
  navLinks(header).forEach((link) => {
    link.inert = inert;
  });
}

function sectionHref(pathname) {
  return NAV_HREFS.find((href) => pathname === href || pathname.startsWith(`${href}/`)) || '';
}

function clearLinkMotion(link) {
  if (!link) return;
  link.getAnimations?.().forEach((animation) => {
    if (typeof CSSTransition !== 'undefined' && animation instanceof CSSTransition) return;
    animation.cancel();
  });
  link.style.opacity = '';
  link.style.width = '';
  link.style.paddingInline = '';
  link.style.color = '';
}

/** Marks the active page on the real nav links. Nothing is copied into context. With
    `foldProject`, a shown title (the Merch product's name) folds away instead of vanishing:
    the menu opening over it. */
function syncCurrentSection(header, currentHref, { foldProject = false } = {}) {
  const path = location.pathname;
  let active = null;

  navLinks(header).forEach((link) => {
    const href = link.getAttribute('href');
    const isCurrent = currentHref === undefined
      ? path === href || path.startsWith(`${href}/`)
      : href === currentHref;
    if (isCurrent) {
      active = link;
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  navLinks(header).forEach(clearLinkMotion);

  // Opening, the title folds away so the menu never sits over it: a section's own name, or on
  // Home the highlighted project's (no section is current there), which comes back when the
  // menu closes (unfoldHeaderProject).
  if (foldProject) closeHeaderProject(header, { comeBack: !active });
  else if (active) setHeaderProject(null);
}

function measureBubbles(header) {
  const nav = header.querySelector('.site-header__nav');
  const previousNav = nav.style.width;
  nav.style.width = 'max-content';
  navLinks(header).forEach((link) => {
    const previous = link.style.width;
    link.style.width = 'max-content';
    link.style.paddingInline = 'var(--gap)';
    link.style.setProperty('--full', `${link.getBoundingClientRect().width}px`);
    link.style.width = previous;
    link.style.paddingInline = '';
  });
  nav.style.width = previousNav;
}

/** The pieces that grow and fold with the menu (--bubble): its links. */
function bubbleTargets(header) {
  return [...navLinks(header)];
}

/** The menu has folded away: the closed row, with nothing left over from the motion. */
function settleMenuClosed(header) {
  window.clearTimeout(closeTimer);
  bubbleTargets(header).forEach((target) => target.style.removeProperty('--bubble'));
  header.removeAttribute('data-open');
  header.removeAttribute('data-closing');
  productMenuClosed();
  fadeViewsIn(header);
}

/** How long the whole fold takes, last link included, with a margin: the fallback for when
    the links' transitionend never comes (a background tab, or a page change cutting it short). */
function menuFoldAllMs(header) {
  const style = getComputedStyle(header);
  const fold = parseFloat(style.getPropertyValue('--fold-duration')) * 1000;
  const stagger = parseFloat(style.getPropertyValue('--fold-stagger'));
  const links = navLinks(header).length;
  return (Number.isFinite(fold) ? fold : 500) + (Number.isFinite(stagger) ? stagger : 30) * links + 250;
}

// Phone: List and Stack sit where the column opens. They fade out in place instead of
// jumping with the column and vanishing, and fade back once it has closed.
let viewsFade = null;
// A fade on the expo-out was three quarters done in its first frame, so on a phone it read
// as a cut. The List and Stack fades use this even curve instead. (About's tab switch uses
// the expo-out on purpose: it matches the client's own site.)
const FADE_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)';
const FADE_OUT_MS = 300;
const FADE_IN_MS = 400;

function endViewsFade() {
  if (!viewsFade) return;
  window.clearTimeout(viewsFade.timer);
  viewsFade.header.removeAttribute('data-views-fading');
  viewsFade.views.style.translate = '';
  viewsFade.animation.cancel();
  viewsFade = null;
}

/** Returns a step to run once the menu has opened, or nothing when there is nothing to fade. */
function fadeViewsOut(header) {
  endViewsFade();
  const views = header.querySelector('[data-work-views]');
  if (!phone.matches || reducedMotion.matches || !views || views.hidden) return null;
  const box = views.getBoundingClientRect();
  if (box.width < 1) return null;
  return () => {
    header.setAttribute('data-views-fading', '');
    const now = views.getBoundingClientRect();
    views.style.translate = `${box.left - now.left}px ${box.top - now.top}px`;
    const animation = views.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_OUT_MS, easing: FADE_EASING, fill: 'forwards' });
    viewsFade = { header, views, animation, timer: window.setTimeout(endViewsFade, FADE_OUT_MS + 20) };
  };
}

function fadeViewsIn(header) {
  endViewsFade();
  const views = header.querySelector('[data-work-views]');
  if (!phone.matches || reducedMotion.matches || !views || views.hidden) return;
  // Leaving Work (a section tapped in the menu): List and Stack stay away while the menu
  // closes and the page changes. Fading them back in here showed them for a moment.
  if (header.classList.contains('is-views-out')) return;
  if (views.getAnimations().length) return;
  views.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_IN_MS, easing: FADE_EASING });
}

/** `fromAbout`: the menu comes back as About closes, so the product title and price were
 *  never showing and must not fade out (productMenuOpening would show them first). */
function applyNav(open, moveFocus, currentHref, { fromAbout = false } = {}) {
  const header = document.querySelector('.site-header');
  if (!header) return;

  const nav = header.querySelector('.site-header__nav');
  const toggle = header.querySelector('.site-header__toggle');
  const wasSettled = header.classList.contains('is-settled');

  window.clearTimeout(closeTimer);
  navOpen = open;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');

  syncCurrentSection(header, currentHref, { foldProject: open });

  if (open) {
    window.clearTimeout(unfoldTimer);
    // On a phone the menu column would cover the news, so opening it closes the news.
    if (phone.matches) dismissNews();
    // Idle close starts once the menu has settled (transitionend), not mid-open.
    clearMenuIdle();
    // Work list follows the growing menu so the gap stays one pixel.
    document.dispatchEvent(new CustomEvent('crystal:menu-motion'));
    measureBubbles(header);
    header.removeAttribute('data-closing');
    // Measured while the title is still shown, then kept over the Merch link as it shrinks.
    if (!fromAbout) productMenuOpening(header);
    const fadeViews = fadeViewsOut(header);
    header.setAttribute('data-open', '');
    raiseMenuFooter();
    updateFooterPush();
    pinProductMorph();
    fadeViews?.();
    setLinksInert(header, false);
    // The x stays beside the menu, so it stays clickable to close.
    toggle.removeAttribute('inert');
    if (moveFocus) {
      nav.querySelector('a')?.focus();
    }
    if (wasSettled) return;

    header.classList.remove('is-settled');
    const links = bubbleTargets(header);
    // Opened again while it was still closing: the close left its own --bubble values,
    // so pin the current size, then let the stylesheet grow every bubble to 1. Reversing
    // --bubble from the stylesheet gets stuck in this browser. From fully closed there is
    // nothing to pin, and pinning would switch off the labels' and gaps' transitions too.
    if (!links.some((link) => link.style.getPropertyValue('--bubble'))) return;
    const currents = links.map(
      (link) => getComputedStyle(link).getPropertyValue('--bubble').trim() || '0',
    );
    links.forEach((link, index) => {
      link.getAnimations().forEach((animation) => {
        if (animation.transitionProperty === '--bubble') animation.cancel();
      });
      link.style.transition = 'none';
      link.style.setProperty('--bubble', currents[index]);
    });
    header.offsetWidth;
    links.forEach((link) => {
      link.style.transition = '';
      link.style.removeProperty('--bubble');
    });
    return;
  }

  toggle.removeAttribute('inert');
  setLinksInert(header, true);
  if (moveFocus) toggle.focus();
  // A plain close (not a menu link leaving the page) brings back a title it folded away.
  if (currentHref === undefined) unfoldHeaderProject(header);
  clearMenuIdle();
  document.dispatchEvent(new CustomEvent('crystal:menu-motion'));
  // A menu link leaves the page with the footer still up, so only a plain close lowers it.
  if (currentHref === undefined) {
    lowerFooter();
    updateFooterPush();
  }

  const close = () => {
    if (navOpen || !header.isConnected) return;
    const links = bubbleTargets(header);
    const currents = links.map(
      (link) => getComputedStyle(link).getPropertyValue('--bubble').trim() || '0',
    );
    // Pin before data-closing. Otherwise the stylesheet drops --bubble to 0
    // and that reverse transition sticks at the first frame. Transitions are back on
    // before data-closing, so the labels and the gaps fade and shrink with the boxes.
    links.forEach((link, index) => {
      link.getAnimations().forEach((animation) => {
        if (animation.transitionProperty === '--bubble') animation.cancel();
      });
      link.style.transition = 'none';
      link.style.setProperty('--bubble', currents[index]);
    });
    header.offsetWidth;
    links.forEach((link) => {
      link.style.transition = '';
    });
    header.offsetWidth;
    header.setAttribute('data-closing', '');
    links.forEach((link) => {
      link.style.setProperty('--bubble', '0');
    });
    if (currents.every((current) => parseFloat(current) === 0)) {
      settleMenuClosed(header);
      return;
    }
    closeTimer = window.setTimeout(() => {
      if (!navOpen && header.isConnected && header.hasAttribute('data-closing')) settleMenuClosed(header);
    }, menuFoldAllMs(header));
  };

  header.classList.remove('is-settled');
  // Each label fades as its own box folds, so the fold starts with the x at once.
  close();
}

/** Closes the menu. The project title bubble stays put. */
export function closeNav() {
  if (navOpen) applyNav(false, false);
}

function aboutPanel(header) {
  return header?.querySelector('[data-about-panel]');
}

let aboutMotion = 0;
let endAboutClose = null;

function clearAboutMotion() {
  window.clearTimeout(aboutMotion);
  aboutMotion = 0;
  const panel = aboutPanel(document.querySelector('.site-header'));
  if (endAboutClose && panel) panel.removeEventListener('transitionend', endAboutClose);
  endAboutClose = null;
}

function hideAbout() {
  clearAboutMotion();
  endTabSwap();
  const header = document.querySelector('.site-header');
  aboutOpen = false;
  if (!header) return;
  header.removeAttribute('data-about');
  header.removeAttribute('data-about-closing');
  const panel = aboutPanel(header);
  if (panel) {
    panel.hidden = true;
    panel.inert = true;
  }
  header.querySelector('[data-about-open]')?.setAttribute('aria-expanded', 'false');
  // News opened with About closes with it; an already-open popup stays.
  closeNewsWithAbout();
}

/** Leaving the page from About: the windows fold away, then the page can change. */
export function leaveAbout() {
  const header = document.querySelector('.site-header');
  const panel = aboutPanel(header);
  if (!aboutOpen || !header || !panel || reducedMotion.matches) {
    dismissAbout();
    return Promise.resolve();
  }
  clearAboutMotion();
  closeNewsWithAbout();
  if (panel.dataset.menuWidth) panel.style.setProperty('--about-from', '0px');
  header.setAttribute('data-about-closing', '');
  return new Promise((resolve) => {
    const finish = () => {
      clearAboutMotion();
      // The header row comes back without the current section, ready for the next one.
      navLinks(header).forEach((link) => link.removeAttribute('aria-current'));
      leftFromAbout = true;
      dismissAbout();
      resolve();
    };
    endAboutClose = (event) => {
      if (event && (event.target !== panel || event.propertyName !== '--about-w')) return;
      finish();
    };
    panel.addEventListener('transitionend', endAboutClose);
    const grow = parseFloat(getComputedStyle(header).getPropertyValue('--grow-duration')) * 1000 || 500;
    aboutMotion = window.setTimeout(endAboutClose, grow * 2 + 100);
  });
}

/** Closes the about panel. The menu stays as it was. */
export function dismissAbout() {
  if (!aboutOpen) return;
  hideAbout();
  const toggle = document.querySelector('.site-header__toggle');
  if (!navOpen && toggle) {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open menu');
  }
}

function snapNavClosed(header) {
  window.clearTimeout(closeTimer);
  navOpen = false;
  header.classList.remove('is-settled', 'is-section-swap');
  header.removeAttribute('data-open');
  header.removeAttribute('data-closing');
  header.querySelector('.site-header__nav')?.style.removeProperty('--bubble');
  navLinks(header).forEach((link) => {
    link.getAnimations?.().forEach((animation) => animation.cancel());
    link.style.transition = '';
    link.style.removeProperty('--bubble');
  });
  setLinksInert(header, true);
}

/** The element that fills the panel for a tab: the copy, the team, or the shared news panel. */
function aboutView(panel, tab) {
  if (tab === 'team') return panel.querySelector('.about-panel__team');
  if (tab === 'news') return panel.closest('.site-header')?.querySelector('[data-news-panel]');
  return panel.querySelector('.about-panel__body');
}

function applyAboutTab(panel, tab) {
  panel.dataset.aboutView = tab;
  const scroller = tab === 'news'
    ? aboutView(panel, tab)?.querySelector('[data-news-photos]')
    : tab === 'team'
      ? aboutView(panel, tab)
      : panel.querySelector('.about-panel__text');
  if (scroller) scroller.scrollTop = 0;
}

let tabSwap = null;

function endTabSwap() {
  if (!tabSwap) return;
  window.clearTimeout(tabSwap.timer);
  tabSwap.out?.cancel();
  tabSwap = null;
}

/** Phone only: shows the copy, the team, or the shared news panel. Desktop ignores this.
    In an open panel the old tab fades out, then the new one fades in (as in the reference). */
function showAboutTab(panel, tab) {
  if (!panel) return;
  panel.querySelectorAll('.about-panel__tab').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.aboutTab === tab));
  });
  endTabSwap();
  const header = panel.closest('.site-header');
  const from = panel.dataset.aboutView;
  const oldView = from && from !== tab ? aboutView(panel, from) : null;
  if (!oldView || !header?.hasAttribute('data-about') || !phone.matches || reducedMotion.matches) {
    applyAboutTab(panel, tab);
    return;
  }
  // As on the client's site: the old contents fade out over the fade duration, then the new
  // ones fade in over the same, both on the opening curve.
  const fade = parseFloat(getComputedStyle(header).getPropertyValue('--fade-duration')) * 1000 || 300;
  // Only the contents fade: the red frame stays up while they change.
  const contents = (view) => (view ? [...view.children].filter((child) => !child.matches('.about-panel__team-head, .news-panel__head')) : []);
  const fadeOut = contents(oldView).map((child) =>
    child.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade, easing: uiEasing(), fill: 'forwards' }),
  );
  const swap = { out: { cancel: () => fadeOut.forEach((animation) => animation.cancel()) }, timer: 0 };
  // A timer, not the animation's end: a background tab never runs it.
  swap.timer = window.setTimeout(() => {
    if (tabSwap !== swap) return;
    tabSwap = null;
    applyAboutTab(panel, tab);
    swap.out.cancel();
    contents(aboutView(panel, tab)).forEach((child) =>
      child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade, easing: uiEasing() }),
    );
  }, fade);
  tabSwap = swap;
}

/**
 * Runs `end` once a window's motion is over: on its last frame normally (onfinish, set by the
 * caller), and after `ms` as a fallback for a background tab, which never runs animations.
 * While `animation` still plays (slowed down in DevTools) or is held, the fallback keeps waiting.
 * Returns a cancel function.
 */
function endAfter(animation, ms, end) {
  let timer = 0;
  const check = () => {
    // Running, or held still by the About close (foldWindowsOnto), which ends it itself.
    if (!document.hidden && ['running', 'paused'].includes(animation.playState)) timer = window.setTimeout(check, 100);
    else end();
  };
  timer = window.setTimeout(check, ms + 100);
  return () => window.clearTimeout(timer);
}

/**
 * Desktop: About's and Team's own x close their window as News's own x does (news.css), so
 * all three close the same way: the text fades out, the window folds up and down to a
 * header-high strip, and once that has landed it narrows to nothing. This starts the fade and
 * the fold on `element` and returns them with the delay and length for its narrowing.
 */
function foldLikeNews(header, element, contents) {
  const style = getComputedStyle(header);
  const seconds = (name, fallback) => parseFloat(style.getPropertyValue(name)) * 1000 || fallback;
  const fold = seconds('--fold-duration', 500);
  const fade = seconds('--fade-duration', 300);
  const bubble = parseFloat(style.getPropertyValue('--height-bubble')) || 24;
  const half = Math.max(0, (element.getBoundingClientRect().height - bubble) / 2);
  const easing = uiEasing();
  const animations = [
    element.animate([{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: `inset(${half}px 0px ${half}px 0px)` }], {
      duration: fold,
      easing,
      fill: 'forwards',
    }),
    ...contents.map((child) => child.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade, easing, fill: 'forwards' })),
  ];
  return { animations, narrow: { delay: landedMs(fold), duration: fold, easing, fill: 'backwards' } };
}

let teamMotion = null;

function endTeamMotion(panel) {
  if (!teamMotion) return;
  teamMotion.stop();
  teamMotion.animations.forEach((animation) => animation.cancel());
  const closed = teamMotion.closing;
  if (closed) panel?.setAttribute('data-team-closed', '');
  teamMotion = null;
  // Its scroll line was put away for the fold (placeTeamLine): back if Team stayed open.
  if (!closed) placeTeamLine(panel);
}

/** Desktop: Team is a window of its own beside About. Its x folds just it away, and "Meet
    our team" in About brings it back. The row narrows or widens on the opening curve. */
function setTeamOpen(panel, open) {
  // "Meet our team" while Team is still folding away on its own x: the fold plays back from
  // where it is, so Team unfolds the way it went. Mid-fold it isn't marked closed yet, so the
  // check below ignored the click and Team closed anyway.
  if (open && teamMotion?.closing) {
    teamMotion.closing = false;
    teamMotion.unfolding = true;
    teamMotion.animations.forEach((animation) => animation.reverse());
    return;
  }
  if (!panel || panel.hasAttribute('data-team-closed') !== open) return;
  endTeamMotion(panel);
  const header = panel.closest('.site-header');
  const from = panel.getBoundingClientRect().width;
  panel.toggleAttribute('data-team-closed', !open);
  const to = panel.getBoundingClientRect().width;
  if (reducedMotion.matches || Math.abs(from - to) < 1) return;
  // Closing keeps the team showing while the row narrows over it, then takes it away.
  if (!open) panel.removeAttribute('data-team-closed');
  const ms = parseFloat(getComputedStyle(header).getPropertyValue('--grow-duration')) * 1000 || 500;
  // Opening grows the row on the site's curve (--ease-out). Closing is News's close (foldLikeNews).
  const team = panel.querySelector('.about-panel__team');
  const folding = !open && team
    ? foldLikeNews(header, team, [...team.querySelectorAll(':scope > .about-panel__team-head > *, :scope > .team__list, :scope > .team__scroll')])
    : null;
  const options = folding ? folding.narrow : { duration: ms, easing: uiEasing() };
  const animation = panel.animate([{ width: `${from}px` }, { width: `${to}px` }], options);
  const animations = [animation, ...(folding?.animations || [])];
  const total = (options.delay || 0) + options.duration;
  teamMotion = { animations, closing: !open, stop: endAfter(animation, total, () => endTeamMotion(panel)) };
  if (!open) placeTeamLine(panel);
  // Ends on the motion's own last frame. A timer alone often came a frame late, and for that
  // frame the row was back at full width.
  animation.onfinish = () => endTeamMotion(panel);
  if (open) {
    teamMotion.closing = false;
    panel.querySelector('.about-panel__team')?.scrollTo(0, 0);
  }
}

/** The thin white line beside the team portraits while there are more below (scroll-line.js). */
function placeTeamLine(panel) {
  const team = panel?.querySelector('.about-panel__team');
  // Team folding away on its own x: its line sits outside the window (on the panel), so the
  // fold can't cover it, and it hung beside the closing window. It goes at once instead, and
  // comes back once Team has unfolded (endTeamMotion) if "Meet our team" stops the fold.
  if (teamMotion?.closing || teamMotion?.unfolding) {
    const line = panel?.querySelector('[data-team-scroll]');
    if (line) line.hidden = true;
    return;
  }
  placeScrollLine(
    panel?.querySelector('[data-team-scroll]'),
    team,
    team?.querySelector('[data-team-list]'),
    team?.querySelector('.about-panel__team-head'),
  );
}

const teamLineWatched = new WeakSet();

/** The About panel persists with the header, so its team line is wired up once. */
function watchTeamLine(header) {
  const panel = aboutPanel(header);
  const team = panel?.querySelector('.about-panel__team');
  if (!panel || !team || teamLineWatched.has(panel)) return;
  teamLineWatched.add(panel);
  watchScrollLine(team, [panel, team], () => placeTeamLine(panel));
}

/** Desktop: Team has a window of its own and it is showing. */
function teamWindowOpen(panel) {
  // One already folding away on its own x counts as closed: About's x then closes everything,
  // instead of leaving About open with no window showing.
  if (teamMotion?.closing) return false;
  return Boolean(panel?.querySelector('.about-panel__team')) && !panel.hasAttribute('data-team-closed');
}

let copyMotion = null;

function endCopyMotion(panel) {
  if (!copyMotion) return;
  copyMotion.stop();
  copyMotion.animations.forEach((animation) => animation.cancel());
  if (copyMotion.closing) panel?.setAttribute('data-copy-closed', '');
  copyMotion = null;
}

/** Desktop: About's own x folds just the About window away, as Team's does. The About
    window narrows to nothing on the opening curve while the row narrows with it, so Team
    slides into its place. */
function setCopyOpen(panel, open) {
  if (!panel || panel.hasAttribute('data-copy-closed') !== open) return;
  endCopyMotion(panel);
  const header = panel.closest('.site-header');
  const copy = panel.querySelector('.about-panel__copy');
  const from = panel.getBoundingClientRect().width;
  const copyWidth = copy?.getBoundingClientRect().width || 0;
  panel.toggleAttribute('data-copy-closed', !open);
  const to = panel.getBoundingClientRect().width;
  if (!copy || reducedMotion.matches || Math.abs(from - to) < 1) return;
  if (!open) panel.removeAttribute('data-copy-closed');
  const ms = growMs(header);
  const gap = parseFloat(getComputedStyle(header).getPropertyValue('--small-gap')) || 1;
  const full = `${copyWidth || to - from}px`;
  // Opening widens and fades it in on the site's curve. Closing is News's close (foldLikeNews):
  // it doesn't fade as a whole, only its text, before it folds and narrows.
  const folding = open
    ? null
    : foldLikeNews(header, copy, [...copy.querySelectorAll(':scope > .about-panel__head > *, :scope > .about-panel__body > *')]);
  const shut = { width: '0px', minWidth: '0px', marginRight: `${-gap}px`, ...(open ? { opacity: 0 } : {}) };
  const shown = { width: full, minWidth: '0px', marginRight: '0px', ...(open ? { opacity: 1 } : {}) };
  const options = folding ? folding.narrow : { duration: ms, easing: uiEasing() };
  const animations = [
    panel.animate([{ width: `${from}px` }, { width: `${to}px` }], options),
    copy.animate(open ? [shut, shown] : [shown, shut], options),
    ...(folding?.animations || []),
  ];
  const total = (options.delay || 0) + options.duration;
  copyMotion = {
    closing: !open,
    animations,
    stop: endAfter(animations[0], total, () => endCopyMotion(panel)),
  };
  // Team slides into About's place: its scroll line (on the panel) follows it every frame.
  // Placed only on resize, it trailed a frame behind, outside the panel's edge, and vanished
  // for most of the motion.
  const motion = copyMotion;
  const follow = () => {
    if (copyMotion !== motion) return;
    placeTeamLine(panel);
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  // Ends on the motion's own last frame (see setTeamOpen).
  animations[0].onfinish = () => endCopyMotion(panel);
}

function openAbout(moveFocus) {
  const header = document.querySelector('.site-header');
  if (!header || document.body.dataset.page === 'project') return;
  // Archive: the column bar folds into the header first, then About opens from there.
  if (header.classList.contains('is-archive-open') && !reducedMotion.matches) {
    collapseArchive().then(() => {
      if (!aboutOpen) openAbout(moveFocus);
    });
    return;
  }
  clearAboutMotion();
  clearFoldGhost();
  // Desktop: the windows start as a strip over the open menu, so the menu turns into them,
  // and close back to its width. News stays in its own place beside them, so only the
  // menu's width counts.
  const nav = header.querySelector('.site-header__nav');
  let menuWidth = 0;
  if (!phone.matches && navOpen && nav) menuWidth = nav.getBoundingClientRect().width;
  const stripWidth = menuWidth;
  // Same news element as the popup: leave it if open; otherwise open it with About.
  openNewsWithAbout();
  snapNavClosed(header);
  aboutOpen = true;
  const panel = aboutPanel(header);
  panel?.style.setProperty('--about-from', `${Math.round(stripWidth)}px`);
  if (panel) panel.dataset.menuWidth = String(Math.round(menuWidth));
  if (panel) {
    panel.hidden = false;
    panel.inert = false;
    const team = panel.querySelector('.about-panel__team');
    if (team) team.scrollTop = 0;
    endTeamMotion(panel);
    panel.removeAttribute('data-team-closed');
    endCopyMotion(panel);
    panel.removeAttribute('data-copy-closed');
    showAboutTab(panel, 'about');
  }
  header.setAttribute('data-about', '');
  if (panel && !reducedMotion.matches) {
    header.setAttribute('data-about-closing', '');
    panel.offsetWidth;
    header.removeAttribute('data-about-closing');
  }
  header.querySelector('[data-about-open]')?.setAttribute('aria-expanded', 'true');
  // The + stays a + beside the windows: each window closes with its own x, and the +
  // goes back to the menu.
  const toggle = header.querySelector('.site-header__toggle');
  toggle?.removeAttribute('inert');
  toggle?.setAttribute('aria-expanded', 'false');
  toggle?.setAttribute('aria-label', 'Back to menu');
  if (moveFocus) header.querySelector('[data-about-close]')?.focus();
}

/**
 * The menu comes back as it was before About opened, without replaying its entrance (the
 * client's notes): its boxes take their full size at once, where they were, and only the
 * labels fade in, all together (one after another read as the entrance again). Called right
 * after applyNav reopens it.
 */
function settleMenuAtOnce(header) {
  if (!header) return;
  bubbleTargets(header).forEach((target) => {
    target.getAnimations().forEach((animation) => {
      if (animation.transitionProperty === '--bubble' || animation.transitionProperty === 'margin-right') {
        animation.finish();
      } else if (animation.transitionProperty === 'color') {
        animation.effect?.updateTiming({ delay: 0 });
      }
    });
  });
  header.querySelector('.site-header__nav')?.getAnimations().forEach((animation) => animation.finish());
  // Work's List and Stack are hidden while the menu is open. Coming back from About they were
  // shown at full strength for a moment and then faded out (their fade-out transition ran from
  // About's layout): they go at once instead.
  header.querySelector('[data-work-views]')?.getAnimations().forEach((animation) => animation.finish());
}

function finishAboutClose(moveFocus) {
  if (!aboutOpen) return;
  const header = document.querySelector('.site-header');
  hideAbout();
  applyNav(true, moveFocus, undefined, { fromAbout: true });
  settleMenuAtOnce(header);
  reopenArchiveBar();
}

/** Closes about and opens the menu, so About is a button again. */
function closeAboutToNav(moveFocus) {
  const header = document.querySelector('.site-header');
  if (!aboutOpen || !header || header.hasAttribute('data-about-closing') || foldPending) return;
  const panel = aboutPanel(header);
  if (!panel || reducedMotion.matches) {
    closeNewsWithAbout();
    finishAboutClose(moveFocus);
    return;
  }
  // Desktop, the client's notes: one box, width and height coming in together, lands on the
  // About tab in one movement, its edges covering the windows' contents as they pass, with the
  // open menu in place the whole time (foldWindowsOnto). It used to fold into a long strip,
  // the text fading out while the panel was still large, and only then shorten.
  if (!phone.matches) {
    foldWindowsOnto(header, panel, moveFocus);
    return;
  }

  // Phone, as the client asks: the open menu is back at once, at full size and where it was,
  // and the window folds away behind it onto the About button, as the desktop strip does. It
  // used to fold first and only then bring the menu back, so for the length of the fold only
  // the logo and the x showed, and the menu read as collapsing and opening again. News, when
  // it is the open tab, goes at once with the window, as on desktop: closed with About's
  // layout gone, it would fold in the header row instead.
  const from = panel.getBoundingClientRect();
  hideNewsNow();
  finishAboutClose(moveFocus);
  foldGhostOnto(header, from);
}

/**
 * A plain red box, `from` (a viewport rect), folding onto the About button's live box over
 * one opening length, then taken away. The phone About close ends with it. It sits at
 * z-index 1, under the phone menu column (2 in header.css), so the menu shows the whole time.
 */
function foldGhostOnto(header, from) {
  const aboutLink = header.querySelector('[data-about-open]');
  if (!aboutLink || from.width < 1) return;
  clearFoldGhost();
  const ghost = document.createElement('div');
  ghost.setAttribute('aria-hidden', 'true');
  // Behaviour styles, inline because the box only lives for this motion.
  Object.assign(ghost.style, {
    position: 'absolute',
    zIndex: '1',
    background: 'var(--foreground-color)',
    pointerEvents: 'none',
  });
  header.append(ghost);
  foldGhost = ghost;
  const grow = growMs(header);
  const t0 = performance.now();
  // It follows the button's live box as the menu settles (the current section's button is
  // narrower than its measured width, so a precomputed target landed a few pixels off).
  const place = () => {
    const box = header.getBoundingClientRect();
    const to = aboutLink.getBoundingClientRect();
    const e = uiEase(Math.min(1, (performance.now() - t0) / grow));
    const mix = (a, b) => a + (b - a) * e;
    const top = mix(from.top, to.top);
    const left = mix(from.left, to.left);
    ghost.style.top = `${top - box.top}px`;
    ghost.style.left = `${left - box.left}px`;
    ghost.style.width = `${Math.max(0, mix(from.right, to.right) - left)}px`;
    ghost.style.height = `${Math.max(0, mix(from.bottom, to.bottom) - top)}px`;
  };
  const done = () => {
    if (foldGhost === ghost) clearFoldGhost();
  };
  place();
  const frame = () => {
    if (foldGhost !== ghost) return;
    place();
    if (performance.now() - t0 < grow) requestAnimationFrame(frame);
    else done();
  };
  requestAnimationFrame(frame);
  // A background tab never runs the frames: take the box away anyway.
  window.setTimeout(done, grow + 150);
}

let foldGhost = null;

/** Takes away the folding box of an About close (foldGhostOnto, foldWindowsOnto). */
function clearFoldGhost() {
  foldGhost?.remove();
  foldGhost = null;
}

/** The shared opening and closing length (--grow-duration), in ms. */
function growMs(header) {
  return parseFloat(getComputedStyle(header).getPropertyValue('--grow-duration')) * 1000 || 500;
}

/**
 * Desktop: About's windows (News beside them too) close onto the About tab in the menu, the
 * client's notes. The menu is back at once, settled where it was, and stays in front. Behind it, a copy of the
 * windows as they were stays still while one box clips it, its four edges running together
 * from around the windows to the About tab's box over one opening length on the site's curve,
 * so the edges cover the text and pictures where they sit. It ends under the About tab's own
 * box, then goes. Nothing fades.
 */
function foldWindowsOnto(header, panel, moveFocus) {
  const aboutLink = header.querySelector('[data-about-open]');
  const news = header.querySelector('[data-news-panel]:not([hidden])');
  // Anything still moving (a window folding away on its own x, News closing) holds still where
  // it is until the copy takes over, and the copy keeps it as it was there. Landing it at once
  // instead snapped a half-folded Team shut and brought "Meet our team" in, just before the
  // copy started closing.
  const moving = [...panel.getAnimations({ subtree: true }), ...(news?.getAnimations({ subtree: true }) || [])];
  moving.forEach((animation) => animation.pause());
  const windows = [news, panel].filter((element) => element?.getClientRects().length);
  // The box starts around the windows that show (the panel is as tall as About even when only
  // the shorter Team is left).
  const parts = [news, ...panel.querySelectorAll(':scope > .about-panel__copy, :scope > .about-panel__team')]
    .filter((element) => element?.getClientRects().length)
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0);
  if (!aboutLink || !parts.length) {
    endCopyMotion(panel);
    endTeamMotion(panel);
    moving.forEach((animation) => animation.cancel());
    hideNewsNow();
    finishAboutClose(moveFocus);
    return;
  }
  const boxes = windows.map((element) => element.getBoundingClientRect());
  const left = Math.min(...parts.map((rect) => rect.left));
  const top = Math.min(...parts.map((rect) => rect.top));
  const from = new DOMRect(left, top, Math.max(...parts.map((rect) => rect.right)) - left, Math.max(...parts.map((rect) => rect.bottom)) - top);

  clearFoldGhost();
  // A stand-in for the header in its About state, so the copies keep the styles that state
  // gives the windows. Behaviour styles, inline, because it only lives for this motion.
  const layer = document.createElement('div');
  layer.className = 'site-header';
  // News closing on its own x keeps its closing styles (its text faded out) in the copy.
  ['data-about', 'data-news', 'data-news-closing'].forEach((name) => {
    if (header.hasAttribute(name)) layer.setAttribute(name, '');
  });
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  Object.assign(layer.style, {
    position: 'absolute',
    inset: 'auto',
    left: '0px',
    top: '0px',
    width: '0px',
    height: '0px',
    margin: '0px',
    padding: '0px',
    display: 'block',
    transform: 'none',
    translate: 'none',
    // Under the logo, the menu and the +, over the page.
    zIndex: '-1',
    pointerEvents: 'none',
    // Hidden until its pictures are ready (see below).
    visibility: 'hidden',
  });
  const copies = windows.map((element, index) => {
    const copy = element.cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach((child) => child.removeAttribute('id'));
    // The thin white scroll lines (beside the News pictures and the Team portraits) say there is
    // more to scroll; closing, they read as a scroll bar left in the shrinking box.
    holdMotion(element, copy);
    copy.querySelectorAll('[data-news-scroll], [data-team-scroll]').forEach((line) => line.remove());
    Object.assign(copy.style, {
      position: 'absolute',
      margin: '0px',
      transition: 'none',
      width: `${boxes[index].width}px`,
      height: `${boxes[index].height}px`,
    });
    layer.append(copy);
    return copy;
  });
  header.append(layer);
  foldGhost = layer;

  // Scrolled and filled in as they were.
  windows.forEach((element, index) => {
    const copied = [copies[index], ...copies[index].querySelectorAll('*')];
    [element, ...element.querySelectorAll('*')].forEach((original, n) => {
      const twin = copied[n];
      if (!twin) return;
      if (original.scrollTop || original.scrollLeft) {
        twin.scrollTop = original.scrollTop;
        twin.scrollLeft = original.scrollLeft;
      }
      if ('value' in original && original.value !== undefined && twin.value !== original.value) twin.value = original.value;
    });
  });

  // The copied pictures are new images to the browser: drawn at once, they were blank for a
  // frame or two while they decoded (6 to 23ms here), and the windows flickered as the close
  // began. The copy waits, hidden, until they are decoded (at most 150ms), while the real
  // windows stay on screen; then it takes their place.
  // Only the pictures that show: the rest (a closed Team's portraits) are never seen, and
  // waiting for them to load held the close for the whole 150ms.
  const pictures = windows.flatMap((element, index) => {
    const originals = [...element.querySelectorAll('img')];
    const twins = [...copies[index].querySelectorAll('img')];
    return twins.filter((twin, n) => originals[n]?.getClientRects().length);
  });
  pictures.forEach((picture) => {
    picture.loading = 'eager';
    picture.decoding = 'sync';
  });
  foldPending = true;
  Promise.race([
    Promise.all(pictures.map((picture) => picture.decode().catch(() => {}))),
    new Promise((resolve) => window.setTimeout(resolve, 150)),
  ]).then(() => {
    foldPending = false;
    // Something else took About away meanwhile, or is (a page change, leaveAbout): nothing to fold.
    if (foldGhost !== layer || !aboutOpen || header.hasAttribute('data-about-closing')) {
      if (foldGhost === layer) clearFoldGhost();
      moving.forEach((animation) => {
        if (animation.playState === 'paused') animation.play();
      });
      return;
    }
    // The real windows go now: their held motions end with them.
    endCopyMotion(panel);
    endTeamMotion(panel);
    endTabSwap();
    moving.forEach((animation) => {
      if (animation.playState === 'paused') animation.cancel();
    });
    layer.style.visibility = '';
    swapWindowsForCopy(header, layer, copies, boxes, from, aboutLink, moveFocus);
  });
}

/**
 * Gives `copy` (a fresh clone of `element`) the values `element` and everything in it show
 * mid-motion (a fold's clip, a fade's opacity, a width or News's --news), inline, so the copy
 * looks exactly like the windows held still. Set before the copy is in the page, so nothing
 * in it transitions to them.
 */
function holdMotion(element, copy) {
  const originals = [element, ...element.querySelectorAll('*')];
  const twins = [copy, ...copy.querySelectorAll('*')];
  originals.forEach((original, n) => {
    const twin = twins[n];
    const animations = original.getAnimations?.() || [];
    if (!twin || !animations.length) return;
    const style = getComputedStyle(original);
    animations.forEach((animation) => {
      const properties = animation.transitionProperty
        ? [animation.transitionProperty]
        : Object.keys(animation.effect?.getKeyframes()[0] || {})
            .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key))
            .map((key) => (key.startsWith('--') ? key : key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)));
      properties.forEach((property) => twin.style.setProperty(property, style.getPropertyValue(property)));
    });
  });
}

/** Set while the About close waits for its copy's pictures (foldWindowsOnto). */
let foldPending = false;

/** The second half of foldWindowsOnto: the copy takes the windows' place and folds away. */
function swapWindowsForCopy(header, layer, copies, boxes, from, aboutLink, moveFocus) {
  // The menu, back at once and settled, in front of the copy.
  hideNewsNow();
  hideAbout();
  applyNav(true, moveFocus, undefined, { fromAbout: true });
  settleMenuAtOnce(header);
  reopenArchiveBar();

  // The layer covers the screen, measured once the header is back in its menu state. It needs
  // a real box: Chrome runs a clip-path animation on the compositor, sized from the element's
  // own box, and on a 0 × 0 layer the clip didn't show at all while it played (only paused).
  const corner = layer.getBoundingClientRect();
  Object.assign(layer.style, {
    left: `${-corner.left}px`,
    top: `${-corner.top}px`,
    width: `${document.documentElement.clientWidth}px`,
    height: `${window.innerHeight}px`,
  });
  // Each copy exactly where its window was on screen. The second pass takes off whatever a
  // copy's own styles add to where it is placed.
  const origin = layer.getBoundingClientRect();
  copies.forEach((copy, index) => {
    copy.style.left = `${boxes[index].left - origin.left}px`;
    copy.style.top = `${boxes[index].top - origin.top}px`;
    const at = copy.getBoundingClientRect();
    copy.style.left = `${2 * boxes[index].left - at.left - origin.left}px`;
    copy.style.top = `${2 * boxes[index].top - at.top - origin.top}px`;
  });

  const to = aboutLink.getBoundingClientRect();
  const clip = (rect) => {
    const l = rect.left - origin.left;
    const t = rect.top - origin.top;
    const r = rect.right - origin.left;
    const b = rect.bottom - origin.top;
    return `polygon(${l}px ${t}px, ${r}px ${t}px, ${r}px ${b}px, ${l}px ${b}px)`;
  };
  // Where the box travels past the windows (Team alone sits beside the About tab), there is no
  // copy to show: plain red under the copies there, with a hole where the windows were, so the
  // box stays solid and the gaps between windows don't turn red.
  const under = document.createElement('div');
  // The windows' box, measured from the corner of the red area.
  const pathLeft = Math.min(from.left, to.left);
  const pathTop = Math.min(from.top, to.top);
  const hole = [from.left - pathLeft, from.top - pathTop, from.right - pathLeft, from.bottom - pathTop];
  Object.assign(under.style, {
    position: 'absolute',
    left: `${pathLeft - origin.left}px`,
    top: `${pathTop - origin.top}px`,
    width: `${Math.max(from.right, to.right) - pathLeft}px`,
    height: `${Math.max(from.bottom, to.bottom) - pathTop}px`,
    background: 'var(--foreground-color)',
    clipPath: `polygon(evenodd, 0px 0px, 100% 0px, 100% 100%, 0px 100%, 0px 0px, ${hole[0]}px ${hole[1]}px, ${hole[0]}px ${hole[3]}px, ${hole[2]}px ${hole[3]}px, ${hole[2]}px ${hole[1]}px, ${hole[0]}px ${hole[1]}px)`,
  });
  layer.prepend(under);
  const grow = growMs(header);
  const fold = layer.animate([{ clipPath: clip(from) }, { clipPath: clip(to) }], {
    duration: grow,
    easing: uiEasing(),
    fill: 'forwards',
  });
  const done = () => {
    if (foldGhost === layer) clearFoldGhost();
  };
  fold.onfinish = done;
  // A background tab never runs the animation: take the copy away anyway. While it still
  // plays (slowed down in DevTools), wait for its own end.
  const fallback = () => {
    if (foldGhost !== layer) return;
    if (!document.hidden && fold.playState === 'running') window.setTimeout(fallback, 100);
    else done();
  };
  window.setTimeout(fallback, grow + 150);
}

// A product handing its title back to the Merch page has already slid it into place
// (product.js): the name shows at once there instead of growing out of nothing.
let projectAtOnce = '';

/** The next time the header shows `title` as the project, it shows without motion. */
export function showHeaderProjectAtOnce(title) {
  projectAtOnce = title;
}

/** Marks a name too long for the room it has (header.css caps the width), so it ends in "…"
    instead of being cut at both ends. Called with the bubble at max-content. */
function markTruncated(link) {
  const capped = link.getBoundingClientRect().width;
  link.style.maxWidth = 'none';
  const natural = link.getBoundingClientRect().width;
  link.style.maxWidth = '';
  link.toggleAttribute('data-truncated', natural > capped + 0.5);
}

function paintHeaderProject(link, title, href) {
  if (projectAtOnce && projectAtOnce === title) {
    projectAtOnce = '';
    link.hidden = false;
    link.style.transition = 'none';
    link.href = href;
    link.textContent = title;
    link.style.color = '';
    link.style.width = 'max-content';
    markTruncated(link);
    link.style.width = `${link.getBoundingClientRect().width}px`;
    link.offsetWidth;
    link.style.transition = '';
    return;
  }
  projectAtOnce = '';
  const fromWidth = link.hidden ? 0 : link.getBoundingClientRect().width;
  const fadeIn = !link.hidden && !reducedMotion.matches;

  link.hidden = false;
  link.style.transition = 'none';
  if (fadeIn) link.style.color = 'transparent';
  link.href = href;
  link.textContent = title;
  link.style.width = 'max-content';
  markTruncated(link);
  const toWidth = link.getBoundingClientRect().width;
  link.style.width = `${fromWidth}px`;
  link.offsetWidth;

  if (reducedMotion.matches) {
    link.style.transition = '';
    link.style.width = '';
    link.style.color = '';
    return;
  }

  link.style.transition = '';
  link.style.width = `${toWidth}px`;
  // From hidden, the padding has to grow with the width, or the bubble starts 14px wide.
  if (!fromWidth) {
    link.animate([{ paddingInline: '0px' }, {}], { duration: motionMs(link.closest('.site-header')), easing: 'linear' });
  }
  if (fadeIn) link.offsetWidth;
  link.style.color = '';
}

/**
 * The title bubble is sized in pixels from its text. Measured before the font had loaded
 * (a first visit), that width was too narrow and the name came out cut short. Once fonts
 * are in, a shown title is measured again and eased to its real width.
 */
function refitHeaderProject() {
  const link = document.querySelector('[data-header-project]');
  // Not while it is closing (its width is going to 0 before it hides).
  if (!link || link.hidden || !link.textContent || !link.style.width || link.style.width === '0px') return;
  const shown = link.getBoundingClientRect().width;
  const previous = link.style.width;
  link.style.transition = 'none';
  link.style.width = 'max-content';
  markTruncated(link);
  const needed = link.getBoundingClientRect().width;
  link.style.width = previous;
  link.offsetWidth;
  link.style.transition = '';
  if (Math.abs(needed - shown) > 0.5) link.style.width = `${needed}px`;
}

if (document.fonts) {
  document.fonts.ready.then(refitHeaderProject);
  document.fonts.addEventListener?.('loadingdone', refitHeaderProject);
}

/** Shows a label in the bubble between the logo and the menu. */
// Counts every change of the project name, so a delayed step meant for an older one
// (closeHeaderProject) never clears a newer one.
let projectTurn = 0;
// The title the menu folded away on Home, to bring back when it closes on the same page.
let foldedProject = null;
let unfoldTimer = 0;

export function setHeaderProject(project) {
  const link = document.querySelector('[data-header-project]');
  if (!link) return;

  window.clearTimeout(titleTimer);
  window.clearTimeout(unfoldTimer);
  projectTurn += 1;
  // A new name (or none) replaces one the menu folded away.
  foldedProject = null;

  const nextHref = project?.href || (project?.slug ? `/projects/${project.slug}` : '');
  if (!project?.title || !nextHref) {
    link.hidden = true;
    link.removeAttribute('href');
    link.textContent = '';
    link.style.width = '';
    link.style.color = '';
    return;
  }

  const nextTitle = project.title;
  if (!link.hidden && link.textContent === nextTitle && link.getAttribute('href') === nextHref) {
    // Back to the name already there before a pending change had painted (a quick scroll
    // back and forth on Merch): its text was faded out for that change and stayed invisible.
    link.style.color = '';
    return;
  }

  const reveal = () => paintHeaderProject(link, nextTitle, nextHref);
  const canFade = !link.hidden && link.textContent && !reducedMotion.matches;
  if (!canFade) {
    reveal();
    return;
  }

  link.style.color = 'transparent';
  titleTimer = window.setTimeout(reveal, 160);
}

/** Width of a link when it is the one on screen, including its padding. */
function fullLinkWidth(link, padding) {
  const previousWidth = link.style.width;
  const previousPad = link.style.paddingInline;
  link.style.width = 'max-content';
  link.style.paddingInline = padding;
  const width = Math.ceil(link.getBoundingClientRect().width);
  link.style.width = previousWidth;
  link.style.paddingInline = previousPad;
  return width;
}

function linkByHref(header, href) {
  if (!href) return null;
  return header.querySelector(`.site-header__links .site-header__link[href="${CSS.escape(href)}"]`);
}

function measureSectionWidths(header) {
  const widths = {};
  navLinks(header).forEach((link) => {
    const href = link.getAttribute('href');
    if (href) widths[href] = fullLinkWidth(link, 'var(--inline-gap)');
  });
  return widths;
}

function delay(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/** How long the open menu takes to fold away: the staggered links, until the last is gone. */
function menuCloseMs(header) {
  const style = getComputedStyle(header);
  // The links fold on --ease-fold (the site's curve); the next page needn't wait for its tail.
  const fold = landedMs(parseFloat(style.getPropertyValue('--fold-duration')) * 1000);
  const stagger = parseFloat(style.getPropertyValue('--fold-stagger'));
  if (!Number.isFinite(fold) || !Number.isFinite(stagger)) return motionMs(header);
  return fold + stagger * (navLinks(header).length - 1);
}

function motionMs(header) {
  const ms = parseFloat(getComputedStyle(header).getPropertyValue('--transition-duration')) * 1000;
  return Number.isFinite(ms) ? ms : SECTION_MS;
}

let leaveGeneration = 0;
let leftFromAbout = false;

/**
 * The next page paints its nav already settled. Shrink the old link and grow
 * the new one here, then navigate, so the change is not a cut.
 */
function swapClosedSection(header, from, to, generation) {
  // The closed phone header shows no section, so there is nothing to swap.
  if (phone.matches) return Promise.resolve();
  const outgoing = linkByHref(header, from);
  const incoming = linkByHref(header, to);
  // A section change started before the last one finished skips that one's clean-up, so
  // its link could keep --bubble: 1 and stay open as an empty block in the row. Fold any
  // such leftover away with this change.
  const stale = [...navLinks(header)].filter(
    (link) => link !== outgoing && link !== incoming && link.style.getPropertyValue('--bubble'),
  );
  if ((!outgoing && !incoming) || outgoing === incoming) {
    stale.forEach((link) => link.style.removeProperty('--bubble'));
    return Promise.resolve();
  }

  const widths = measureSectionWidths(header);
  navLinks(header).forEach((link) => {
    const href = link.getAttribute('href');
    if (widths[href]) link.style.setProperty('--full', `${widths[href]}px`);
  });

  const links = [outgoing, incoming, ...stale].filter(Boolean);
  header.classList.add('is-section-swap');
  links.forEach((link) => {
    link.getAnimations?.().forEach((animation) => animation.cancel());
    link.style.transition = 'none';
    // Stale links start from where they were left, open.
    link.style.setProperty('--bubble', link === incoming ? '0' : '1');
  });
  // Move the marker while the widths are pinned, so max-content cannot snap.
  navLinks(header).forEach((link) => {
    if (incoming && link === incoming) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  header.offsetWidth;
  links.forEach((link) => {
    link.style.transition = '';
  });
  if (outgoing) outgoing.style.setProperty('--bubble', '0');
  stale.forEach((link) => link.style.setProperty('--bubble', '0'));
  if (incoming) incoming.style.setProperty('--bubble', '1');

  // Once the swap has visually landed on the site's curve.
  const swapMs = landedMs(parseFloat(getComputedStyle(header).getPropertyValue('--grow-duration')) * 1000 || 500);
  return delay(swapMs + 40).then(() => {
    if (generation !== leaveGeneration || !header.isConnected) return;
    links.forEach((link) => {
      link.style.transition = 'none';
      link.style.removeProperty('--bubble');
    });
    header.classList.remove('is-section-swap');
    header.offsetWidth;
    links.forEach((link) => {
      link.style.transition = '';
    });
  });
}

/** The menu closed where it had folded the title away (Home): it grows back once the menu
 *  has folded, so the two never overlap. Opening the menu again meanwhile keeps it away. */
function unfoldHeaderProject(header) {
  window.clearTimeout(unfoldTimer);
  if (!foldedProject) return;
  const show = () => {
    const folded = foldedProject;
    foldedProject = null;
    const link = document.querySelector('[data-header-project]');
    if (navOpen || !folded || !link || folded.path !== location.pathname) return;
    window.clearTimeout(titleTimer);
    projectTurn += 1;
    // From wherever the fold had got to: the bubble widens again from there, or from nothing.
    link.getAnimations().forEach((animation) => animation.cancel());
    paintHeaderProject(link, folded.title, folded.href);
  };
  if (reducedMotion.matches) show();
  else unfoldTimer = window.setTimeout(show, menuCloseMs(header));
}

/** Shrinks the centered project title. The next page opens its own. With `comeBack`, the
 *  title is kept so a plain menu close can bring it back (unfoldHeaderProject). */
function closeHeaderProject(header, { comeBack = false } = {}) {
  const link = header.querySelector('[data-header-project]');
  if (!link || link.hidden) return Promise.resolve();
  foldedProject = comeBack && link.textContent
    ? { title: link.textContent, href: link.getAttribute('href') || '', path: location.pathname }
    : null;
  const turn = projectTurn;

  const from = Math.ceil(link.getBoundingClientRect().width);
  link.style.transition = 'none';
  link.style.width = `${from}px`;
  link.offsetWidth;
  link.style.transition = '';
  link.style.width = '0px';
  // The padding shrinks with the width, so the bubble does not vanish from 14px wide.
  const padding = reducedMotion.matches
    ? null
    : link.animate([{}, { paddingInline: '0px' }], { duration: motionMs(header), easing: 'linear', fill: 'forwards' });

  return delay(motionMs(header)).then(() => {
    padding?.cancel();
    // A new name was set meanwhile (the next page, or Merch again): it stays.
    if (!link.isConnected || link.hidden || turn !== projectTurn) return;
    link.hidden = true;
    link.textContent = '';
    link.removeAttribute('href');
    link.style.width = '';
    link.style.color = '';
    link.style.transition = '';
  });
}

/** Plays the nav change, then resolves true once this navigation may proceed. */
export function prepareSectionLeave(nextPathname, currentPathname = location.pathname) {
  const generation = ++leaveGeneration;
  const proceed = (promise) => promise.then(() => generation === leaveGeneration);

  if (reducedMotion.matches) return Promise.resolve(true);

  const header = document.querySelector('.site-header');
  const next = sectionHref(nextPathname);
  // Leaving from About: its windows folded away with the section bubble hidden, so the
  // next section grows in from nothing instead of the old one popping back first.
  const current = leftFromAbout ? '' : sectionHref(currentPathname);
  leftFromAbout = false;
  if (!header || next === current) return Promise.resolve(true);
  if (!current && !next) return Promise.resolve(true);

  const nav = header.querySelector('.site-header__nav');
  if (nav && getComputedStyle(nav).display === 'none') return Promise.resolve(true);

  if (current === '/work') header.classList.add('is-views-out');

  const project = closeHeaderProject(header);
  let section;
  if (navOpen) {
    applyNav(false, false, next);
    section = delay(menuCloseMs(header) + 40);
  } else {
    section = swapClosedSection(header, current, next, generation);
  }

  return proceed(Promise.all([section, project, collapseArchive()]));
}

// The pieces of the header row. A new page can rearrange them: on the Archive, News hangs
// below the column bar instead of sitting in the row, so the nav and the + move over.
const ROW_PARTS = '.site-header__logo, [data-news-panel], .site-header__context, .site-header__nav, .site-header__toggle';
let rowBefore = null;

function rowPlaces(header) {
  const origin = header.getBoundingClientRect();
  const places = new Map();
  header.querySelectorAll(ROW_PARTS).forEach((element) => {
    if (element.parentElement !== header || !element.getClientRects().length) return;
    const box = element.getBoundingClientRect();
    places.set(element, { x: box.left - origin.left, y: box.top - origin.top });
  });
  return places;
}

/* ---------- The header changing place ----------

   On a phone the header sits in a different place on each page: docked at the bottom on
   Home, Merch and Work (stack and list), in the middle elsewhere. The
   distance can be most of the screen, so on the opening curve at its usual length it covered
   80px or more in a frame and read as a drop. It glides on the site's curve over twice the
   grow duration, which halves the first frames' speed; most of the way is still covered in
   the first third. */

/** How long the header and whatever moves with it take to change place. */
export function headerGlideMs(header = document.querySelector('.site-header')) {
  const grow = header ? parseFloat(getComputedStyle(header).getPropertyValue('--grow-duration')) : NaN;
  return (Number.isFinite(grow) ? grow * 1000 : 500) * 2;
}

/** The docked header eases `top` as the footer pushes it (footer.css). A page or view change
 *  starts that transition too, which made the header drop on its own: end it, so the header
 *  is measured at its new place and only the glide moves it. */
export function settleHeaderPlace(header = document.querySelector('.site-header')) {
  header?.getAnimations().forEach((animation) => {
    if (animation.transitionProperty === 'top') animation.finish();
  });
}

// A frame this quick is a calm one (30fps still counts). The hold never lasts longer than
// this from its first frame; a background tab, which runs no frames, starts it after
// HOLD_IDLE_MS.
const CALM_FRAME_MS = 40;
const HOLD_MAX_MS = 300;
const HOLD_IDLE_MS = 1000;

/**
 * Holds `animation` on its first frame while the page is still busy laying itself out, then
 * plays it from rest. A glide starts in the same moment a new page or view is laid out, and
 * the next frames can take 60-100ms (the Awards page clones its list, for one). The site's curve
 * covers its fastest stretch in exactly that time, so the header jumped 100px or more in one
 * frame. It now waits for two calm frames in a row (a few hundredths of a second on a light
 * page), never more than HOLD_MAX_MS. The timer covers a background tab, which never runs
 * frames. `onStart` runs as it starts.
 */
export function startAfterPaint(animation, onStart) {
  if (!animation) return animation;
  animation.pause();
  // Counted from the first frame: the page change that set this up can itself be one long frame.
  let t0 = 0;
  let last = 0;
  let calm = 0;
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    if (animation.playState === 'paused') animation.play();
    onStart?.();
  };
  const frame = (now) => {
    if (started) return;
    if (!t0) t0 = now;
    calm = last && now - last < CALM_FRAME_MS ? calm + 1 : 0;
    last = now;
    if (calm >= 2 || now - t0 >= HOLD_MAX_MS) start();
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.setTimeout(start, HOLD_IDLE_MS);
  return animation;
}

/** Slides `element` from `dx`, `dy` pixels away to where it is now. */
export function glideFrom(element, dx, dy, ms = headerGlideMs()) {
  if (!element || reducedMotion.matches || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return null;
  // Added to the header's own translate (header-scroll.js), not instead of it.
  return startAfterPaint(
    element.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], {
      duration: ms,
      easing: uiEasing(),
      composite: 'add',
    }),
  );
}

// Where the header box was before a section change. Project pages move it themselves
// (project.js), behind the black cover.
let headerBefore = null;

/** After a swap between two pages that are not project pages, the header glides to its new place. */
function glideHeaderToPlace(header) {
  const from = headerBefore;
  headerBefore = null;
  if (!from || document.body.dataset.page === 'project') return;
  // A full page load holds the header with its own transform (Base.astro); leave that one be.
  if (header.dataset.flipToTop) return;
  // Take the move over from project.js, so the header is not slid twice.
  delete header.dataset.flipTop;
  delete header.dataset.flipLeft;
  delete header.dataset.flipWidth;
  try {
    sessionStorage.removeItem('crystal-header-from');
  } catch {
    // Nothing to take over, then.
  }
  // The Work page sets its view later (work.js). Set it now, as Base.astro does on a full
  // load, so the header is measured at the place the view docks it.
  if (document.querySelector('[data-work-list]')) {
    let stored = '';
    try {
      stored = sessionStorage.getItem('work-view') || '';
    } catch {
      // The stack, then.
    }
    if (stored === 'list') document.body.dataset.workView = 'list';
  }
  settleHeaderPlace(header);
  const to = header.getBoundingClientRect();
  glideFrom(header, from.left - to.left, from.top - to.top, headerGlideMs(header));
}

/** Runs just before a page swap: where each piece sits in the header row. */
export function rememberHeaderRow() {
  rowBefore = null;
  headerBefore = null;
  const header = document.querySelector('.site-header');
  if (!header || reducedMotion.matches || document.body.dataset.page === 'project') return;
  rowBefore = rowPlaces(header);
  const box = header.getBoundingClientRect();
  headerBefore = { top: box.top, left: box.left };
}

/** After the swap and the page's own setup, pieces the new page moved slide there instead
    of jumping (page.js calls this). */
export function slideHeaderRow(header = document.querySelector('.site-header')) {
  const before = rowBefore;
  rowBefore = null;
  if (header) header.rowSettled = null;
  if (!header || !before || reducedMotion.matches || document.body.dataset.page === 'project') return;
  const after = rowPlaces(header);
  const ms = parseFloat(getComputedStyle(header).getPropertyValue('--grow-duration')) * 1000 || 500;
  let moved = false;
  let resolveRowStarted = null;
  const rowStarted = new Promise((resolve) => {
    resolveRowStarted = resolve;
  });
  after.forEach((place, element) => {
    const from = before.get(element);
    if (!from) return;
    const dx = from.x - place.x;
    const dy = from.y - place.y;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    moved = true;
    // Held with the header's own glide (glideFrom), so the row and the header move as one.
    startAfterPaint(
      element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }], {
        duration: ms,
        easing: uiEasing(),
        composite: 'add',
      }),
      resolveRowStarted,
    );
  });
  // Settles when the slide has visually landed on the site's curve (it may be held a moment
  // first, startAfterPaint). The archive waits for it before its column bar opens, so the
  // two never move over each other (archive.js).
  header.rowSettled = moved ? rowStarted.then(() => delay(landedMs(ms))) : null;
}

/** Syncs the active link without replaying the open/close menu animation. */
export function setUpHeader() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  watchTeamLine(header);
  // A section change leaves the previous page's raise mid-flight; start clean.
  clearFooterReveal();
  leftFromAbout = false;
  // A title folded by the menu belonged to the page that was left.
  foldedProject = null;
  window.clearTimeout(unfoldTimer);

  syncCurrentSection(header);
  updateFooterPush();

  const nav = header.querySelector('.site-header__nav');
  const toggle = header.querySelector('.site-header__toggle');
  const views = header.querySelector('[data-work-views]');
  const onWork = sectionHref(location.pathname) === '/work';
  if (views) {
    if (onWork && views.hidden) views.classList.add('is-views-in');
    else views.classList.remove('is-views-in');
    views.hidden = !onWork;
  }
  header.classList.remove('is-views-out');
  glideHeaderToPlace(header);

  if (document.body.dataset.page === 'project') dismissAbout();

  if (aboutOpen) {
    header.setAttribute('data-about', '');
    header.removeAttribute('data-open');
    header.removeAttribute('data-closing');
    setLinksInert(header, true);
    toggle?.removeAttribute('inert');
    toggle?.setAttribute('aria-expanded', 'false');
    toggle?.setAttribute('aria-label', 'Back to menu');
    const panel = aboutPanel(header);
    if (panel) {
      panel.hidden = false;
      panel.inert = false;
    }
    header.querySelector('[data-about-open]')?.setAttribute('aria-expanded', 'true');
    return;
  }

  if (navOpen) {
    header.setAttribute('data-open', '');
    header.classList.add('is-settled');
    header.removeAttribute('data-closing');
    setLinksInert(header, false);
    toggle?.removeAttribute('inert');
    // Menu stayed open across the swap: show this page's footer the same way.
    raiseMenuFooter();
    updateFooterPush();
    bumpMenuIdle();
    document.dispatchEvent(new CustomEvent('crystal:menu-motion'));
  } else {
    header.removeAttribute('data-open');
    header.removeAttribute('data-closing');
    header.classList.remove('is-section-swap');
    // Quick clicks through the menu could leave an old section's link held open; only
    // this page's section shows in the closed row.
    // A menu link that left the page also cut the fold short, so its links kept the folded
    // --bubble: 0 the stylesheet already gives a closed row. Both go: the next opening starts clean.
    window.clearTimeout(closeTimer);
    navLinks(header).forEach((link) => {
      const bubble = link.style.getPropertyValue('--bubble').trim();
      if (bubble === '0' || (!link.hasAttribute('aria-current') && bubble === '1')) {
        link.style.removeProperty('--bubble');
      }
    });
    setLinksInert(header, true);
    toggle?.removeAttribute('inert');
  }
}

document.addEventListener('pointerover', (event) => {
  if (!navOpen || !(event.target instanceof Element)) return;
  if (event.target.closest('.site-header__nav, .site-header__toggle')) bumpMenuIdle();
});

document.addEventListener('focusin', (event) => {
  if (!navOpen || !(event.target instanceof Element)) return;
  if (event.target.closest('.site-header__nav, .site-header__toggle')) bumpMenuIdle();
});

// While the menu opens, each link grows from nothing, and a box still growing also trims
// where the link can be tapped. A quick tap then lands on the links' container instead. Hand
// it to the link whose full box is under the finger, so an early tap still works.
document.addEventListener(
  'click',
  (event) => {
    if (!navOpen || !(event.target instanceof Element) || !event.target.matches('.site-header__links')) return;
    const link = [...event.target.querySelectorAll('.site-header__link')].find((candidate) => {
      const box = candidate.getBoundingClientRect();
      return (
        box.width > 0 &&
        event.clientX >= box.left &&
        event.clientX <= box.right &&
        event.clientY >= box.top &&
        event.clientY <= box.bottom
      );
    });
    if (!link) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    link.click();
  },
  true,
);

document.addEventListener('click', (event) => {
  if (navOpen && event.target instanceof Element && event.target.closest('.site-header__nav, .site-header__toggle')) {
    bumpMenuIdle();
  }
  const aboutButton = event.target.closest('[data-about-open]');
  if (aboutButton) {
    clearMenuIdle();
    openAbout(aboutButton.matches(':focus-visible'));
    return;
  }

  const teamClose = event.target.closest('[data-team-close]');
  if (teamClose) {
    const panel = teamClose.closest('[data-about-panel]');
    // The last window open: the whole panel goes back to the menu.
    // About already closed, or folding away on its own x (the same, see teamWindowOpen).
    if (panel?.hasAttribute('data-copy-closed') || copyMotion?.closing) closeAboutToNav(teamClose.matches(':focus-visible'));
    else setTeamOpen(panel, false);
    return;
  }

  const aboutTab = event.target.closest('[data-about-tab]');
  if (aboutTab) {
    const panel = aboutTab.closest('[data-about-panel]');
    // Desktop shows the windows side by side: the team link brings a closed Team back.
    if (!phone.matches && aboutTab.dataset.aboutTab === 'team') setTeamOpen(panel, true);
    else showAboutTab(panel, aboutTab.dataset.aboutTab);
    return;
  }

  const aboutClose = event.target.closest('[data-about-close]');
  if (aboutClose) {
    const panel = aboutClose.closest('[data-about-panel]');
    // Desktop: each window closes on its own, as Team and News do. Only the last one open
    // takes the whole panel back to the menu. Phone has one window with tabs, so it all goes.
    if (!phone.matches && teamWindowOpen(panel)) {
      setCopyOpen(panel, false);
      if (aboutClose.matches(':focus-visible')) panel.querySelector('[data-team-close]')?.focus();
    } else {
      closeAboutToNav(aboutClose.matches(':focus-visible'));
    }
    return;
  }

  const toggle = event.target.closest('.site-header__toggle');
  if (toggle) {
    if (aboutOpen) {
      closeAboutToNav(toggle.matches(':focus-visible'));
      return;
    }
    applyNav(!navOpen, toggle.matches(':focus-visible'));
    return;
  }

  // News sits beside About as a window of its own: changing item there keeps About open.
  if (aboutOpen && !event.target.closest('[data-about-panel], [data-news-panel]')) {
    // A link leaves the page: page.js folds About away first (leaveAbout).
    if (event.target.closest('a[href]')) return;
    closeAboutToNav(false);
    return;
  }

  // The footer comes up with the menu, so using it keeps the menu open.
  if (navOpen && !event.target.closest('.site-header, .site-footer')) {
    applyNav(false, false);
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (aboutOpen) {
    closeAboutToNav(true);
    return;
  }
  if (navOpen) applyNav(false, true);
});

document.addEventListener('submit', (event) => {
  const form = event.target?.closest?.('[data-about-form]');
  if (!form) return;
  event.preventDefault();
  const email = form.dataset.email;
  if (!email) return;
  const data = new FormData(form);
  const message = data.get('message')?.toString().trim() ?? '';
  const from = data.get('email')?.toString().trim() ?? '';
  const body = from ? `${message}\n\n${from}` : message;
  window.location.href = `mailto:${email}?body=${encodeURIComponent(body)}`;
});

// The footer's newsletter field: an email to the site's address with the visitor's email in
// it. Without an address in Site settings the field still shows and submitting does nothing.
document.addEventListener('submit', (event) => {
  const form = event.target?.closest?.('[data-newsletter]');
  if (!form) return;
  event.preventDefault();
  const email = form.dataset.email;
  const visitor = new FormData(form).get('email')?.toString().trim() ?? '';
  if (!email || !visitor) return;
  const subject = encodeURIComponent('Newsletter');
  window.location.href = `mailto:${email}?subject=${subject}&body=${encodeURIComponent(visitor)}`;
  form.reset();
});

/** Restarts the idle close. Hover, focus or click on the menu counts as use. */
function bumpMenuIdle() {
  window.clearTimeout(menuIdleTimer);
  if (!navOpen || aboutOpen || !phone.matches) return;
  menuIdleTimer = window.setTimeout(() => {
    if (!navOpen || aboutOpen) return;
    idleClosedAt = performance.now();
    applyNav(false, false);
  }, MENU_IDLE_MS);
}

// A tap just after the menu folded by itself does nothing, instead of picking or opening the
// project card that was under the menu. Window capture runs before the page's own listeners.
window.addEventListener(
  'click',
  (event) => {
    if (performance.now() - idleClosedAt > IDLE_TAP_GUARD_MS) return;
    idleClosedAt = -Infinity;
    if (event.target instanceof Element && event.target.closest('.site-header')) return;
    event.preventDefault();
    event.stopPropagation();
  },
  true,
);

function clearMenuIdle() {
  window.clearTimeout(menuIdleTimer);
  menuIdleTimer = 0;
}

/** Desktop: the width the header row reaches once the menu has opened, measured from the
    links' full widths (measureBubbles), so it is right while the menu is still growing. */
function openMenuWidth(header) {
  if (!header) return 0;
  const gap = parseFloat(getComputedStyle(header).getPropertyValue('--small-gap')) || 1;
  let width = 0;
  [...header.children].forEach((piece) => {
    if (piece.matches('.site-header__nav')) {
      const links = [...navLinks(header)];
      // The current page's button is already open and narrower than its measured full width
      // (its own padding), so it counts as it is. Otherwise the row, and the footer sized
      // from it, came out a few pixels too wide (past the + into the Archive list).
      const full = links.reduce((sum, link) => {
        if (link.hasAttribute('aria-current')) {
          const open = link.getBoundingClientRect().width;
          if (open > 1) return sum + open;
        }
        return sum + (parseFloat(link.style.getPropertyValue('--full')) || 0);
      }, 0);
      width += gap + full + gap * Math.max(0, links.length - 1);
      return;
    }
    // The News popup sits in the row beside the logo while it is open.
    if (!piece.matches('.site-header__logo, .news-panel, .site-header__context, .site-header__toggle')) return;
    width += rowPieceWidth(piece);
  });
  return Math.round(width);
}

/** Desktop: shows the footer at the bottom of the screen with the menu, on every page. */
function raiseMenuFooter() {
  // Phone: the menu opens on its own and the footer stays where it is. Closing then has
  // nothing to lower.
  if (phone.matches || footerIsRaised()) return;
  sizeMenuFooter();
  raiseFooter();
}

/** The width a row piece takes beside the logo: none when it is hidden or out of the row. */
function rowPieceWidth(piece) {
  if (!piece) return 0;
  const style = getComputedStyle(piece);
  if (style.display === 'none' || style.position === 'absolute' || style.position === 'fixed') return 0;
  return piece.getBoundingClientRect().width + (parseFloat(style.marginLeft) || 0);
}

/** The width of the row pieces the footer leaves out: the News window and the page's title
    beside the logo. Without them the footer is the same width on every page and with About open. */
function footerExcludedWidth(header) {
  return rowPieceWidth(header.querySelector(':scope > .news-panel')) + rowPieceWidth(header.querySelector(':scope > .site-header__context'));
}

/** Desktop, once the menu has opened: the footer is the logo and the menu links, up to the
    gap before the x. */
function fitFooterToToggle(header) {
  if (phone.matches || !footerIsRaised()) return;
  const logo = header.querySelector('.site-header__logo')?.getBoundingClientRect();
  const toggleEl = header.querySelector('.site-header__toggle');
  const toggle = toggleEl?.getBoundingClientRect();
  if (!logo || !toggle) return;
  // The x and the gap before it are left out.
  const end = toggle.right - rowPieceWidth(toggleEl);
  const width = end - logo.left - footerExcludedWidth(header);
  if (width > 0) setFooterWidth(width);
}

/** Desktop: the footer is as wide as the logo and the open menu links (footer.css), without the
    x, the News window or the title beside the logo. */
function sizeMenuFooter() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  const closeWidth = rowPieceWidth(header.querySelector('.site-header__toggle'));
  setFooterWidth(openMenuWidth(header) - closeWidth - footerExcludedWidth(header));
}

/** The raised footer's width (footer.css reads --menu-w). */
function setFooterWidth(px) {
  document.querySelector('.site-footer')?.style.setProperty('--menu-w', `${Math.max(0, Math.round(px))}px`);
}

/** Phone, header docked at the bottom: the footer pushes it up as it arrives. The
    stylesheet stops it at the middle. */
function updateFooterPush() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  const footer = document.querySelector('.site-footer');
  let push = 0;
  // Home, Work and Merch rise the footer with the menu instead of scrolling, so use where it stops.
  const homeTop = homeFooterTop();
  const footerTop = homeTop ?? (footer?.getClientRects().length ? footer.getBoundingClientRect().top : null);
  if (phone.matches && footerTop !== null && document.body.matches(DOCKED_BOTTOM)) {
    const margin = parseFloat(getComputedStyle(header).getPropertyValue('--margin')) || 20;
    push = Math.max(0, window.innerHeight - margin - footerTop);
  }
  header.style.setProperty('--footer-push', `${Math.round(push)}px`);
  header.toggleAttribute('data-footer', push > 0);
}

window.addEventListener('scroll', updateFooterPush, { passive: true });

window.addEventListener('resize', () => {
  updateFooterPush();
  // The room for the name follows the screen's width (header.css): it may fit now, or not.
  refitHeaderProject();
});

document.addEventListener('transitionend', (event) => {
  if (event.propertyName !== '--bubble') return;
  if (!(event.target instanceof Element) || !event.target.matches('.site-header__link')) return;
  const header = event.target.closest('.site-header');
  if (!header || header.classList.contains('is-section-swap')) return;
  // The links run one after another, so the menu has settled only once the last one ends.
  const running = bubbleTargets(header).some((target) =>
    target.getAnimations().some(
      (animation) => animation.transitionProperty === '--bubble' && animation.playState === 'running',
    ),
  );
  if (running) return;
  if (navOpen) {
    bubbleTargets(header).forEach((target) => target.style.removeProperty('--bubble'));
    header.classList.add('is-settled');
    bumpMenuIdle();
    fitFooterToToggle(header);
  } else {
    settleMenuClosed(header);
  }
});

/*
 * The part of the screen that is really visible, for the phone About window (about.css): its
 * height (--visible-h) and how much is covered at the bottom (--hidden-below), by the browser's
 * toolbar or the keyboard while typing in Get in touch. 100dvh can still count the area behind
 * Safari's toolbar, so the window ran under it (the client's notes). Set on the header, which
 * stays across page changes (the router swaps the html element's attributes). Pinch-zoom
 * changes neither.
 */
function trackVisibleScreen() {
  const viewport = window.visualViewport;
  const header = document.querySelector('.site-header');
  if (!viewport || !header) return;
  if (Math.abs(viewport.scale - 1) > 0.01) return;
  const below = Math.max(0, document.documentElement.clientHeight - (viewport.offsetTop + viewport.height));
  header.style.setProperty('--visible-h', `${Math.round(viewport.height)}px`);
  header.style.setProperty('--hidden-below', `${Math.round(below)}px`);
}

window.visualViewport?.addEventListener('resize', trackVisibleScreen, { passive: true });
window.visualViewport?.addEventListener('scroll', trackVisibleScreen, { passive: true });
document.addEventListener('astro:after-swap', trackVisibleScreen);
trackVisibleScreen();
