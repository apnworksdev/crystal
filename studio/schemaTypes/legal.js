import { DocumentTextIcon } from '@sanity/icons/DocumentText';
import { defineField, defineType } from 'sanity';

/** One legal page (/privacy or /cookies). Each is a single document, named after its type. */
const legalPage = (name, title, path) =>
  defineType({
    name,
    title,
    type: 'document',
    icon: DocumentTextIcon,
    fields: [
      defineField({
        name: 'title',
        type: 'string',
        initialValue: title,
        validation: (rule) => rule.required(),
      }),
      defineField({
        name: 'updated',
        title: 'Last updated',
        type: 'date',
        description: 'Shown under the title. Change it whenever the text changes.',
        options: { dateFormat: 'D MMMM YYYY' },
      }),
      defineField({
        name: 'content',
        title: 'Text',
        type: 'legalText',
        description: `Shown at ${path}. Use Heading for each section.`,
      }),
    ],
    preview: { select: { title: 'title' }, prepare: ({ title: current }) => ({ title: current || title, subtitle: path }) },
  });

export const privacyPage = legalPage('privacyPage', 'Privacy Policy', '/privacy');
export const cookiesPage = legalPage('cookiesPage', 'Cookies Policy', '/cookies');
