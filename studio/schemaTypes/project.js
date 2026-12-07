import { DocumentVideoIcon } from '@sanity/icons/DocumentVideo';
import { defineField, defineType } from 'sanity';

// The Work filters, in their order on the site. Values never change once used (projects keep
// them); web/src/lib/format.js has the same list.
export const PROJECT_CATEGORIES = [
  { title: 'Trailers', value: 'trailer' },
  { title: 'Advertising', value: 'advertisement' },
  { title: 'Gaming', value: 'games' },
  { title: 'Music', value: 'music' },
  { title: 'Music Supervision', value: 'music-supervision' },
  { title: 'Sound Design', value: 'sound-design' },
  { title: 'Mix', value: 'mix' },
];

export const project = defineType({
  name: 'project',
  title: 'Project',
  type: 'document',
  icon: DocumentVideoIcon,
  fieldsets: [{ name: 'pages', title: 'Show on', options: { columns: 2 } }],
  fields: [
    defineField({
      name: 'title',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'displayTitle',
      title: 'Short title',
      type: 'string',
      description:
        'Shown on the Work stack cards, at one size. Keep it short, such as "Project Hail Mary"; the full title stays in the project details. Leave empty to use the title.',
    }),
    defineField({
      name: 'contribution',
      title: "Crystal's contribution",
      type: 'string',
      description:
        'The second line under the title, such as "Custom Music". The format ("Official Trailer") and the client or agency go in the description.',
    }),
    defineField({
      name: 'slug',
      title: 'URL',
      type: 'slug',
      description: 'The project page address. Generate it from the title.',
      options: { source: 'title', maxLength: 96 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'showInWork',
      title: 'Work page',
      type: 'boolean',
      fieldset: 'pages',
      initialValue: false,
    }),
    defineField({
      name: 'showInArchive',
      title: 'Archive page',
      type: 'boolean',
      fieldset: 'pages',
      initialValue: false,
    }),
    defineField({
      name: 'brand',
      title: 'Client',
      type: 'string',
    }),
    defineField({
      name: 'year',
      type: 'number',
      validation: (rule) => rule.required().integer().min(1900).max(2100),
    }),
    defineField({
      name: 'time',
      title: 'Time',
      type: 'string',
      description: 'Timecode in the work list, such as 00:01:58:00.',
    }),
    defineField({
      name: 'categories',
      type: 'array',
      of: [{ type: 'string' }],
      options: { list: PROJECT_CATEGORIES, layout: 'grid' },
    }),
    defineField({
      name: 'mainMedia',
      title: 'Main media',
      type: 'media',
      description: 'Shown at the top of the project page.',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'thumbnail',
      type: 'media',
      description: 'Shown in lists of projects. Videos play muted on a loop. Leave empty to use the main media.',
    }),
    defineField({
      name: 'description',
      type: 'richText',
    }),
    defineField({
      name: 'credits',
      type: 'richText',
    }),
  ],
  orderings: [
    {
      title: 'Year, newest first',
      name: 'yearDesc',
      by: [
        { field: 'year', direction: 'desc' },
        { field: 'title', direction: 'asc' },
      ],
    },
  ],
  preview: {
    select: {
      title: 'title',
      brand: 'brand',
      year: 'year',
      thumbImage: 'thumbnail.image',
      thumbPoster: 'thumbnail.poster',
      mainImage: 'mainMedia.image',
      mainPoster: 'mainMedia.poster',
    },
    prepare: ({ title, brand, year, thumbImage, thumbPoster, mainImage, mainPoster }) => ({
      title,
      subtitle: [brand, year].filter(Boolean).join(' · '),
      media: thumbImage || thumbPoster || mainImage || mainPoster,
    }),
  },
});
