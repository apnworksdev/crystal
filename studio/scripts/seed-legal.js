// Copies the starting Privacy and Cookies text (web/src/lib/legal-defaults.js) into the Studio,
// published, so the client edits it there. Pages that already exist are left alone, so running
// it twice changes nothing. The contact lines link to the email in Site settings.
//
//   npx sanity exec scripts/seed-legal.js --with-user-token
import { getCliClient } from 'sanity/cli';
import { legalDefaults } from '../../web/src/lib/legal-defaults.js';

const client = getCliClient({ apiVersion: '2025-02-19' });
const email = await client.fetch('*[_id == "siteSettings"][0].email');
const { privacy, cookies } = legalDefaults(email || '');

const transaction = client
  .transaction()
  .createIfNotExists({ _id: 'privacyPage', _type: 'privacyPage', ...privacy })
  .createIfNotExists({ _id: 'cookiesPage', _type: 'cookiesPage', ...cookies });
await transaction.commit();

const found = await client.fetch('*[_id in ["privacyPage", "cookiesPage"]]{ _id, title, updated }');
console.log(`Legal pages in ${client.config().dataset}:`);
for (const page of found) console.log(`  ${page._id}: ${page.title} (last updated ${page.updated ?? 'not set'})`);
