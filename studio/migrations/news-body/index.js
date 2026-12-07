// Moves each news item's old pictures (images[]) into its Body, in the same order, and removes
// the old field. Items that already have a Body are left alone.
//
// Dry run (changes nothing, prints the plan):  npx sanity migration run news-body
// For real:                                   npx sanity migration run news-body --no-dry-run
import { at, defineMigration, set } from 'sanity/migrate';

export default defineMigration({
  title: 'Move news pictures into Body',
  documentTypes: ['siteSettings'],
  migrate: {
    document(doc) {
      const items = doc.news?.items ?? [];
      if (!items.some((item) => item.images?.length && !item.body?.length)) return [];
      const moved = items.map((item) => {
        if (!item.images?.length || item.body?.length) return item;
        const { images, ...rest } = item;
        return { ...rest, body: images.map((image) => ({ ...image, _type: 'image' })) };
      });
      return [at('news.items', set(moved))];
    },
  },
});
