import { award } from './award.js';
import { legalText, media, richText } from './fields.js';
import { cookiesPage, privacyPage } from './legal.js';
import { aboutPage, homePage, siteSettings } from './pages.js';
import { product } from './product.js';
import { project } from './project.js';

export const schemaTypes = [
  project,
  award,
  product,
  homePage,
  aboutPage,
  siteSettings,
  privacyPage,
  cookiesPage,
  media,
  richText,
  legalText,
];

/** Types with exactly one document, edited from a fixed place in the Studio. */
export const SINGLETONS = ['homePage', 'aboutPage', 'siteSettings', 'privacyPage', 'cookiesPage'];

/** Types whose published changes go live with "Put changes live". */
export const CONTENT_TYPES = ['project', 'award', 'product', ...SINGLETONS];
