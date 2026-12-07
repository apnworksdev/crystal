import { CogIcon } from '@sanity/icons/Cog';
import { HomeIcon } from '@sanity/icons/Home';
import { UserIcon } from '@sanity/icons/User';
import { UsersIcon } from '@sanity/icons/Users';
import { defineArrayMember, defineField, defineType } from 'sanity';
import { imageField } from './fields.js';

export const homePage = defineType({
  name: 'homePage',
  title: 'Home page',
  type: 'document',
  icon: HomeIcon,
  fields: [
    defineField({
      name: 'projects',
      type: 'array',
      description: 'Shown on the home page in this order. Drag to reorder.',
      of: [defineArrayMember({ type: 'reference', to: [{ type: 'project' }] })],
      validation: (rule) => rule.unique(),
    }),
  ],
  preview: { prepare: () => ({ title: 'Home page' }) },
});

export const aboutPage = defineType({
  name: 'aboutPage',
  title: 'About page',
  type: 'document',
  icon: UsersIcon,
  fields: [
    defineField({
      name: 'content',
      type: 'richText',
    }),
    defineField({
      name: 'team',
      type: 'array',
      description: 'Drag to reorder.',
      of: [
        defineArrayMember({
          name: 'teamMember',
          title: 'Team member',
          type: 'object',
          icon: UserIcon,
          fields: [
            imageField({ name: 'image' }),
            defineField({ name: 'name', type: 'string', validation: (rule) => rule.required() }),
            defineField({ name: 'position', type: 'string' }),
            defineField({ name: 'description', type: 'text', rows: 4 }),
            defineField({
              name: 'favouriteTrack',
              title: 'Favourite track',
              type: 'string',
              description: 'For example: Frontier Psychiatrist — The Avalanches',
            }),
          ],
          preview: {
            select: { title: 'name', subtitle: 'position', media: 'image' },
          },
        }),
      ],
    }),
  ],
  preview: { prepare: () => ({ title: 'About page' }) },
});

export const siteSettings = defineType({
  name: 'siteSettings',
  title: 'Site settings',
  type: 'document',
  icon: CogIcon,
  fields: [
    defineField({
      name: 'title',
      title: 'Site name',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'description',
      title: 'Search description',
      type: 'text',
      rows: 2,
      description: 'Shown by search engines. About 150 characters.',
      validation: (rule) => rule.max(160),
    }),
    defineField({
      name: 'email',
      type: 'string',
      validation: (rule) => rule.email(),
    }),
    defineField({
      name: 'links',
      title: 'Social links',
      type: 'array',
      of: [
        defineArrayMember({
          type: 'object',
          fields: [
            defineField({ name: 'label', type: 'string', validation: (rule) => rule.required() }),
            defineField({ name: 'url', type: 'url', validation: (rule) => rule.required() }),
          ],
        }),
      ],
    }),
    defineField({
      name: 'news',
      type: 'object',
      description:
        'Opens beside the logo a few seconds after a visitor arrives. Once closed, it stays closed until the site is opened in a new tab.',
      fields: [
        defineField({
          name: 'enabled',
          title: 'Show news',
          type: 'boolean',
          initialValue: false,
        }),
        defineField({
          name: 'items',
          type: 'array',
          description: 'Shown in this order. Arrows appear when there is more than one.',
          hidden: ({ parent }) => !parent?.enabled,
          validation: (rule) =>
            rule.custom((value, { parent }) =>
              parent?.enabled && !value?.length ? 'Add an item, or turn news off.' : true,
            ),
          of: [
            defineArrayMember({
              type: 'object',
              name: 'newsItem',
              fields: [
                defineField({ name: 'title', type: 'string', validation: (rule) => rule.required() }),
                defineField({
                  name: 'body',
                  type: 'array',
                  description:
                    'Pictures and text, in the order they scroll. The first picture sets the window size (an item that starts with text gets a portrait window).',
                  of: [
                    imageField({ name: 'image', title: 'Picture' }),
                    defineArrayMember({
                      type: 'object',
                      name: 'newsText',
                      title: 'Text',
                      fields: [defineField({ name: 'text', type: 'richText', validation: (rule) => rule.required() })],
                      preview: {
                        select: { text: 'text' },
                        prepare: ({ text }) => ({
                          title: (text ?? []).flatMap((block) => block.children ?? []).map((child) => child.text).join('') || 'Text',
                          subtitle: 'Text',
                        }),
                      },
                    }),
                  ],
                  validation: (rule) =>
                    rule.custom((value, { parent }) =>
                      value?.length || parent?.images?.length ? true : 'Add a picture or some text.',
                    ),
                }),
                // Before Body, items only had pictures. Shown only while an item still has them,
                // until they are moved into Body; the site shows them meanwhile.
                defineField({
                  name: 'images',
                  title: 'Old pictures',
                  type: 'array',
                  description: 'From before Body. Move these into Body, then remove them here.',
                  of: [imageField({ name: 'image' })],
                  hidden: ({ value }) => !value?.length,
                }),
                defineField({
                  name: 'link',
                  type: 'url',
                  description: 'Optional. Opens when the title is clicked.',
                  validation: (rule) => rule.uri({ scheme: ['http', 'https'], allowRelative: true }),
                }),
              ],
              preview: { select: { title: 'title', media: 'body.0', oldMedia: 'images.0' }, prepare: ({ title, media, oldMedia }) => ({ title, media: media?.asset ? media : oldMedia }) },
            }),
          ],
        }),
      ],
    }),
  ],
  preview: { prepare: () => ({ title: 'Site settings' }) },
});
