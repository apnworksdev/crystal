# Crystal: notes for agents

Portfolio site for a music and sound studio. An Astro site, written in plain JavaScript, with a Sanity Studio
and hosting on Netlify. Read this before changing structure, names or styles.

[README.md](README.md) explains how to run things. [SETUP.md](SETUP.md) covers environments and deploys.

## Ground rules

- **Plain JavaScript only.** No TypeScript, no `.ts` files, no type generation.
- **The site owner writes the CSS.** Don't add or restyle visual CSS unless asked. Behaviour-only CSS, such as
  view transitions, is fine, but say so when you add it.
- **Keep the public site fast.** It's static, and loads nothing from preview mode. Every page ships about
  29 KB of compressed JavaScript (the shared script, the wordmark with its glyph outlines, and Astro's router); the home carousel adds about 10 KB on the home page only.
  Check the size of `web/dist/_astro` after adding anything that runs in the browser.
- **The user handles Git.** Don't commit or push unless asked.

## Repository layout

```
crystal-web/
├── web/          Astro site. Netlify builds this folder ("web" is the base directory)
├── studio/       Sanity Studio. Deployed to *.sanity.studio
├── package.json  shortcuts only (dev:edit, dev:all, setup, test). No workspaces
├── AGENTS.md     this file
├── README.md
└── SETUP.md
```

`web/` and `studio/` are separate npm packages with their own dependencies and `.env` files. Don't merge them
into workspaces, because Netlify would then install the Studio's dependencies on every site build.

## `web/src`

```
components/   reusable pieces (Media, ProjectRoulette, ProjectReel, ProjectList, NewsPanel, AboutPanel, FooterLinks:
              the footer's contents, shown in the page footer and, on phone, at the end of About)
layouts/      page shell (Base.astro): head, header (with the news panel), footer, global styles
lib/          data and helpers, no browser code
  content.js      every Sanity query and the shape of the data pages receive
  placeholders.js sample content, used when SANITY_PROJECT_ID is empty
  video.js        turns Vimeo or MP4 links into embed data
  format.js       rich text to HTML, the Work filter list (CATEGORIES, kept in step with
                  PROJECT_CATEGORIES in the Studio; values never change once used), buyHref
  pages.js        which projects get a page
  card-stack.js   card positions and easing for the merch stack and pile
  work-stack.js   card positions for the Work stack
  awards-loop.js  wrap maths and centred entry for the endless Awards roll
  sound-level.js  the random stand-in spectrum the logo follows when a project video's sound can't be read
  easing.js       the motion curve as a function (cubic-bezier), and when a motion has visually landed
  slice-shift.js  the strips of the picture effect: widths and shifts, scaled to the picture (theirs are a fixed 600px)
  wordmark.js     the client's CRYSTAL wordmark (Modulizer, glyph set V3): letter shapes, width balancing,
                  the wave, bass/mid/treble analysis and layout. No DOM
  format.js also has formatPlayerTime (the player's time: mm:ss, h:mm:ss from an hour)
  legal-defaults.js the starting Privacy and Cookies text, as Sanity rich text
  fit.js          containBox: where a contained (letterboxed) picture sits in its box; the »« effect
                  is drawn over exactly that part
pages/        one file per route
preview/      code that only exists in preview mode (draft-mode route, session check, click-to-edit)
scripts/      browser code (page.js: video autoplay, click-to-load Vimeo player;
              news.js: the news panel, its stories on an Embla carousel loaded when it first opens (drag, a
              trackpad's sideways scroll, the arrows);
              wordmark.js: draws the wordmark into a canvas; logo-motion.js: the header logo canvas; on a project it
              moves while the video plays (its sound when it can be read, a random stand-in otherwise) and
              stops when it pauses; on the mirror it follows the mic (the client's settings: 4× gain, `MIC_PREAMP` in lib/wordmark.js, and
              analyser smoothing 0.8 in mirror.js, FFT 2048; the same ×0.75 move as the player); intro.js: the red intro with the wave, shrinking into the
              logo; slice-shift.js: the one picture effect (the studio's slice shift: upright strips that
              slide past each other, straight edges staying straight), shared by the mirror (camera) and the
              player's »« button (on every video, on from the start and loaded when it first plays; a click
              turns it off, and that holds through pause and resume). Still, as on their build:
              sound doesn't move the strips. WebGL, with soft cuts, for the camera or a
              file it can read; the same strips as an SVG filter on the player's wrapper for Vimeo or an
              unreadable file; motion.js: the motion curve for scripts, read from --ease-out;
              award-scramble.js: the Awards pointer scramble;
              footer-reveal.js: the footer rising from the bottom of the screen with the desktop menu;
              handoff.js: lets Merch hand its motion to a product page instead of the content fade; box-resize.js: dragging the bottom
              edge of the About, Team and News windows; scroll-end.js: scrollend with a fallback for
              Safari, used by every reel and strip that settles; header-scroll.js: moves the header
              sideways when it runs past the screen, never for a swipe inside something that scrolls itself;
              scroll-line.js: the thin white scroll line beside the News pictures and the Team portraits)
styles/       see below
```

- **Data:** pages get data only from functions in `lib/content.js`. Don't query Sanity from a page.
- **New fields:** add them to the query and transform in `content.js`, to `placeholders.js`, and to the
  Studio schema.
- **Browser code:** goes in `scripts/` and must work after an Astro page transition. Run setup on load and on
  `astro:after-swap`, as `page.js` does. Event delegation on `document` only needs registering once.
- **Code for one page** (the home carousel, the Work reel, the merch reel, the product strip) is listed in
  `pageModules` in `page.js` and downloaded only when its page is open, then fetched in the background once the
  browser is idle. Add new single-page code there instead of importing it at the top of `page.js`.
- **Tests** sit next to the file they test (`pages.js` → `pages.test.js`) and use Node's built-in runner, with no
  extra packages. Run `npm test` at the root, or in `web/` or `studio/`. Keep logic worth testing in plain
  functions that don't touch the DOM, as `lib/card-stack.js` does.
- **Imports need a matching dependency.** Anything a file imports must be listed in its own `package.json`, even when
  another package already installs it (`vite` in `web/`, `rxjs` in `studio/`).
- **Non-passive `wheel` or `touchmove` listeners** make every scroll wait for JavaScript. Add them only while their
  page is open, as `archive.js` does.

## Styles

```
web/src/styles/
├── common/
│   ├── variables.css     custom properties: colours, font, spacing, timing
│   ├── fonts.css         @font-face rules. Font files go in web/public/fonts/
│   ├── globals.css       shared reset and utilities, reused across projects. Don't edit
│   ├── main.css          body and main layout for this project
│   └── transitions.css   view transition rules
├── components/           one file per component: ProjectReel.astro → project-reel.css. Also header, footer
│                         and intro, which live in Base.astro
└── pages/                one file per page: awards.astro → awards.css
```

- **Common files:** imported once, in `layouts/Base.astro`, in the order variables, globals, main, transitions.
  `fonts.css` is the exception: Base.astro prints it as its own inline `<style>`, identical on every page, so the
  page router keeps it across page changes. Imported like the others, it was bundled into each page's styles and
  re-added on every change, and the header text blinked and shifted. Keep it that way.
- **Component and page files:** imported by the component or page that uses them, at the top of its frontmatter:
  `import '../styles/pages/awards.css';`. Astro then only loads them on pages that need them.
- **Never** create an index file that imports every stylesheet. It would send all the CSS to every page.
- **`globals.css` is shared across projects.** Put project-specific base styles in `main.css` instead.
- **Phone layout** uses one query, `(max-width: 48rem), (max-height: 30rem) and (pointer: coarse)`, at the end of each
  stylesheet that needs it. `header.js`, `roulette.js`, `reel.js`, `work.js`, `product.js`, `product-strip.js`, `intro.js` and `box-resize.js` repeat it in
  `matchMedia`, and `footer.css`, `header.css`, `about.css` and `awards.css` negate it for desktop. Change all of them together. Desktop menus open
  sideways in the header row (including Work and Archive); the phone column menu is wrapped in that query in
  `header.css`.
- **One motion curve, set in one place.** `--ease-out` in `variables.css` is the site's curve (the Crystal
  guidelines' `cubic-bezier(0.118, 0.085, 0, 1)`). To change it, change that line and `--ease-landed` beside it
  (`npm test` says the right value). CSS uses `var(--ease-out)`; scripts use `uiEasing()` (for `animate()`),
  `uiEase(t)` (frame by frame) and `landedMs(ms)` (waiting for a motion to land) from `scripts/motion.js`, which
  read the same line. Never paste the curve or a landing share like `* 0.56` anywhere else:
  `lib/easing.test.js` fails if the curve appears in another file. The one exception is `follow()` in
  `lib/card-stack.js`, which chases a target that keeps moving and so has to stay a memoryless exponential.
- **Opening motion** (menu, About, Home footer, stacks, page reveal) uses that curve with `--grow-duration`,
  `--fade-duration`, `--text-delay` (80ms: labels fade in that long after their box starts) and `--stagger`
  (30ms, the client's: the leftmost menu box first, each neighbour 30ms later; also the phone column and the
  Work filters, whose boxes grow in width and height like the phone menu's, on their own `--bubble`). Reuse these instead of new timings.
- **Closing uses the same curve.** The client's spec: menu, panels and filters open and close over 500ms on the
  same curve (`--ease-fold` and `--fold-duration` equal the opening values). The desktop footer's lines fade in
  200ms after it opens, 50ms apart (`--footer-stagger`), 300ms each, and all fade out together over 300ms.
- **One serif weight.** Magister ST Bold (700, `--font-weight`) everywhere in the serif UI, the Work stack's titles
  included (the client's notes). There is no Medium face any more. Magister Mono keeps its own cut.
- **Archive is black and white:** archive.css sets `--background-color` to Lacquer and `--foreground-color` to
  Sleeve white on that page only, so the header, logo and footer follow.
- **Window controls:** every x (the menu's, the player bar's, the project details', About, Team, News and the mirror's)
  is a 24px square with the same padding, the client's notes: the icon is the bar's x (`M6.7 6.7L17.3 17.3…` in a
  24 × 24 viewBox) drawn at `scale: 1.1`, as big as the menu's open x. On a phone a window's x has a tap
  area reaching 10px further down (the window clips anything above or to the right).
- **Utility classes come from `globals.css`:** `.sr-only` (visually hidden, still read by screen readers) and
  `.hidden`.

## Naming

| What | Convention | Example |
|---|---|---|
| Astro components and layouts | PascalCase | `ProjectReel.astro` |
| Pages | Lowercase, matching the URL | `awards.astro`, `projects/[slug].astro` |
| CSS, scripts, lib files | kebab-case | `project-reel.css`, `video.js` |
| Component CSS file | Component name in kebab-case | `ProjectReel.astro` → `project-reel.css` |
| CSS classes | BEM | `.block`, `.block__element`, `.block--modifier` |
| CSS custom properties | kebab-case, descriptive | `--foreground-color`, `--transition-duration` |
| Sanity types and fields | camelCase | `homePage`, `mainMedia`, `showInWork` |

### BEM blocks in use

| Block | Where | Elements |
|---|---|---|
| `site-header` | Base layout. The logo is drawn by `__wordmark` (a canvas); the SVG stays for no-JS. On a product page the price is plain text inside `__product-title`, beside the name; `__product` holds Buy. The project player's bar is `__player`; on a phone its `__name` is a fixed tab on the top edge: the title (`__name-label`) and the + (`__name-plus`) are two boxes, like a menu label and its ×; `__play` sits before the seek bar | `__logo`, `__wordmark`, `__nav`, `__link`, `__merch`, `__product-title`, `__product`, `__price`, `__buy`, `__player`, `__name`, `__name-text`, `__name-label`, `__name-plus`, `__name-head`, `__name-title`, `__info`, `__info-close`, `__slot`, `__play`, `__seek`, `__time`, `__close` |
| `site-footer` | Base layout | `__link` |
| `media` | Media.astro (no wrapper element) | `__image`, `__poster`, `__video`, `__play`, `__loop`, `__player` |
| `news-panel` | NewsPanel.astro, in the header beside the logo. Opens only with About, closes on its own x or with About (no second copy) | `__head`, `__title`, `__close`, `__body`, `__images`, `__viewport` (the carousel's clip), `__track`, `__image` (one story, its pictures scrolling inside), `__photos`, `__text` (a text block in an item's body), `__scroll` (the thin white scroll line, placed by scroll-line.js), `__bar` (under the pictures: arrow, centred title, arrow), `__arrow`, `__titles`, `__item-title` |
| `intro` | Base layout, the red intro on first arrival: the plate until the canvas draws | `__plate`, `__canvas` |
| `site-scroll` | Base layout, the scrolling area around the page content | none |
| `project-cover` | Created by `cover.js`: the black layer that opens and closes a project | none |
| `project-roulette` | ProjectRoulette.astro, the home carousel. A row on desktop, a vertical column on phone (`data-axis`). First click highlights (`.is-picked`, title in the header), a second opens | `__viewport`, `__track`, `__slide`, `__card`, `__media` |
| `project-reel` | ProjectReel.astro, on /work. `__title` covers the stage over the cards: the name at the top (two lines at most, growing down) and Crystal's contribution at the bottom (two lines at most, growing up). No client heading (the client is in the project info) | `__stage`, `__stack`, `__card`, `__run`, `__title`, `__name`, `__contribution` |
| `work-list` | ProjectList.astro, the Work list on /work. Styled in `project-list.css`. On a phone the header docks at the bottom, as on the stack, and Filters sits in that row after Stack and List (work.js gives it their width), opening upwards. On desktop, scrolling under a still pointer moves the still to the row now under it | `__head`, `__title`, `__filters`, `__filter`, `__layout`, `__table`, `__rows`, `__row`, `__brand`, `__panel`, `__still`, `__empty` |
| `project` | projects/[slug]. `__fx` is the »« effect's canvas | `__fx`, `__header`, `__title`, `__meta`, `__media`, `__body`, `__contribution`, `__description`, `__credits`, `__credit`, `__credit-label`, `__credit-value` |
| `archive` | archive. A native snapping scroll; rows that pass the bar move above it (`archive.js`) | `__item`, `__index`, `__title`, `__brand`, `__year`, `__time`, `__snaps`, `__snap` (invisible snap points, one per row, that never move) |
| `awards`, `award` | awards | `award__text`, `__char` (one per character, for the scramble), `__ceremony`, `__category`, `__work`, `__image`, `__year` |
| `merch-reel` | merch page | `__stage`, `__stack`, `__card`, `__run` |
| `product-strip` | product page. A row on desktop, a column on phone; the merch pile behind fades away as it opens | `__stage`, `__pile`, `__ghost`, `__track`, `__card`, `__run` |
| `about-panel`, `team`, `team-member` | About panel in the header. There is no /about route. Desktop: News · About · Team windows, each with its own x (Team's sets `data-team-closed`). Team is 288px wide, its photo area `min(620px, 100dvh - 65px)` with two portraits (the client's reference). Get in touch and the footer's newsletter field always show; they send only once Site settings has an email. On a phone the window fits the visible screen (`--visible-h` and `--hidden-below`, set on the header by header.js from `visualViewport`), so the x and Send stay reachable with the browser's toolbar showing. Name and role on the portrait are two consecutive lines | `about-panel__head`, `__team-head`, `__title`, `__tabs`, `__tab`, `__close`, `__text`, `__team-link`, `__contact`, `__email`, `__footer` (phone only), `team__list`, `team__scroll` (the thin white scroll line), `team-member__image` (the name shows over it on hover, focus or a tap), `__card`, `__name`, `__position`, `__description`, `__track`, `__track-label` |
| `mirror` | Hidden /mirror page, opened by three quick clicks (`CLICKS` in `mirror-trigger.js`) on the header logo. No header, footer or router | `__canvas`, `__video`, `__logo`, `__wordmark`, `__bar`, `__enter`, `__toggle`, `__slash`, `__close` |
| `not-found` | 404 page (`404.css`) | `__title`, `__link` |
| `rotate-notice` | Base layout. Covers every page but the project player on a phone held sideways (`rotate-notice.css`); portrait and desktop never see it | `__logo`, `__text` |
| `page-title`, `empty-message`, `rich-text` | Shared | none |

- **Stylesheet names that differ from their component:** `AboutPanel.astro` → `about.css`, `NewsPanel.astro` →
  `news.css`, and `ProjectList.astro` → `project-list.css` (block `work-list`).

- **`.media__*` elements** sit directly inside whatever wraps them, such as `.project-roulette__media` or `.award__image`.
  Size and crop media through the wrapper.
- **`.project__media`** gets `data-kind="video"` or `data-kind="image"` from the main media's type, for styling.
- **JavaScript hooks** use data attributes, not classes: `data-autoplay`, `data-news-panel`,
  `data-vimeo-player`. Renaming a class must never break a script.
- **Renaming:** when you rename a class, search `components`, `layouts`, `pages`, `scripts` and `styles`.

## Content model (Sanity)

| Type | Kind | Notes |
|---|---|---|
| `project` | Documents | `showInWork` and `showInArchive` switches. A project can be on both, one or neither. `credits` is one line per credit, "Role: Name", shown in two columns (`creditRows` in `lib/format.js`). `brand` is shown as "Client". `contribution` is Crystal's part ("Custom Music"), the line under the title on the Work stack and in the project details |
| `homePage` | Single document | Ordered references to projects |
| `award` | Documents | `ceremony`, `category`, `work`, `year`, `image` |
| `product` | Documents | `title`, `price` (a string with currency), `url` (optional), `images`. Buy emails the site's address with the item in the subject; `url` is only used without an email |
| `aboutPage` | Single document | `content` (rich text) and a `team` array. Shown in the header About panel |
| `siteSettings` | Single document | Site name, SEO description, email, social links, `news` (items with a title, a `body` of pictures and text blocks in any order, and an optional title link; an item's older `images` still show until they are moved into `body`, see `studio/migrations/news-body`). Opens in the header only with About |
| `media` | Object | `kind` is `video` or `image`. A video is an uploaded file (`videoFile`, used first) or a link (`videoUrl`): Vimeo, or a direct MP4. Uploaded files are served by Sanity's CDN, which only lets an origin read them (the WebGL effect, the real-sound logo) if it's in the project's CORS origins; elsewhere they still play. Only an MP4 its host shares (CORS) lets the logo follow the real sound and gets the WebGL slice shift with soft cuts; Vimeo moves the logo with a random stand-in and gets the SVG version, with hard cuts |
| `privacyPage`, `cookiesPage` | Single documents | `title`, `updated` (a date) and `content` (`legalText`). Shown at /privacy and /cookies. While `content` is empty the starting text in `lib/legal-defaults.js` shows; `studio/scripts/seed-legal.js` copies it into the Studio once |
| `richText` | Array | Paragraphs, bold, italic and links only |
| `legalText` | Array | Like `richText`, plus headings (h2, h3), bullet lists and site-relative links (/privacy) |

Single documents have fixed IDs equal to their type name and are listed in `SINGLETONS` in
`studio/schemaTypes/index.js`. When adding a content type, also add it to `CONTENT_TYPES` there, for the
"Put changes live" count, and to `presentationTool` locations in `studio/sanity.config.js`.

## Environments

| Environment | Mode | Shows |
|---|---|---|
| Production | Static build | Published content. Deploys only from "Put changes live" or a push to the `production` branch |
| Preview | `SITE_MODE=preview`, server-rendered on the `main` branch deploy | Drafts. Only opens from the Studio |
| Local | `npm run dev:edit` (preview and Studio) or `npm run dev:all` (site and Studio) | |

- **Work on `main`; ship by merging into `production`.** Netlify's production branch is `production`, not `main`.
- **Production deploys cost Netlify credits.** Never add a webhook that deploys on every publish.
- **`SANITY_READ_TOKEN` reads drafts.** It's only allowed in `web/.env` and Netlify's `main` branch. Never put it
  in `netlify.toml`, a `PUBLIC_` variable or a `SANITY_STUDIO_` variable.

## Gotchas

- **Click-to-edit adds invisible characters** to the fields listed in `EDITABLE_FIELDS` in `lib/content.js`. Never
  add a field there that's used in a URL, an attribute, a `transition:name` or a comparison. Wrap such values in
  `stegaClean()` if in doubt.
- **Page content fades** between pages (`fadeContentOut` and `revealContent` in `page.js`); the header has its own
  motion. Opening or closing a project uses the black cover instead. Anything a script has to place, such as a
  reel or strip, must be in place by the end of its setup, before the fade-in starts. Wait on animations with a timer
  fallback too, because a background tab never starts them.
- **Page changes take turns.** `page.js` gives each link click a turn and only the latest one navigates once its leave
  motion is done; once a change is handed to the router (or a project's cover starts), further in-site clicks wait
  for the new page. The back and forward buttons, or a script's own `navigate()` or `history.back()`, cancel any click
  still in its leave motion. The next page is fetched as the link is clicked (`fetchEarly` in `page.js`) and handed
  to the router when it asks, so it loads during the leave motion instead of after it.
- **Motion that starts as a page or view is laid out** (the header glide, the row slide) goes through `startAfterPaint`
  or `glideFrom` in `header.js`. They hold the first frame until the page has settled, so a heavy first frame can't
  eat the fastest part of the curve and read as a jump.
- **Preview has no page transitions.** It uses normal page loads because click-to-edit needs a stable page, so test
  transitions with `npm run dev` or `dev:all`.
- **Project pages look up their slug at runtime.** `pages/projects/[slug].astro` uses the slug instead of
  `getStaticPaths` props, because preview mode renders on the server.
- **Sanity UI in the Studio uses `gap`, not `space`.** `space` is silently ignored in this version of `@sanity/ui`.
- **Icons** are imported from their own path: `import { StarIcon } from '@sanity/icons/Star'`. The root export
  no longer has them.
- **On a project page nothing may leave `transform`, `translate`, `filter` or `contain` on `.site-header`.** Any of them, even at 0,
  makes the header the frame of fixed pieces inside it, and the phone player's title tab would sit on the bar instead
  of the top of the screen (the tab is hidden while the header moves a project in or out). The sideways shift
  (`--header-shift`) only applies while `data-header-shifted` is set.
- **Vimeo playback can't be checked in the built-in browser pane.** It fails even on Vimeo's own player page.
  Check video in a real browser.
