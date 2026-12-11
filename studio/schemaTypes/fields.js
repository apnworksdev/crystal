import { defineArrayMember, defineField, defineType } from 'sanity';

export const altField = defineField({
  name: 'alt',
  title: 'Alt text',
  type: 'string',
  description: 'Describes the image for people using screen readers.',
});

/** An image with hotspot cropping and alt text. */
export const imageField = (options) =>
  defineField({
    type: 'image',
    options: { hotspot: true },
    fields: [altField],
    ...options,
  });

/** A video or an image, chosen by the editor. */
export const media = defineType({
  name: 'media',
  title: 'Media',
  type: 'object',
  fields: [
    defineField({
      name: 'kind',
      title: 'Type',
      type: 'string',
      options: {
        list: [
          { title: 'Video', value: 'video' },
          { title: 'Image', value: 'image' },
        ],
        layout: 'radio',
        direction: 'horizontal',
      },
      initialValue: 'video',
    }),
    defineField({
      name: 'videoFile',
      title: 'Video file',
      type: 'file',
      description:
        'Upload an MP4 here, or use a Video link below. An uploaded file is used first. Uploads use Sanity’s bandwidth, so for the live site a SLATE video link is better.',
      options: { accept: 'video/mp4,video/webm,video/quicktime' },
      hidden: ({ parent }) => parent?.kind === 'image',
    }),
    defineField({
      name: 'videoUrl',
      title: 'Video link',
      type: 'url',
      description:
        'The direct video file from SLATE: it starts with https://d1ko11x0ybxl0h.cloudfront.net/ and ends in .mp4. On the SLATE page, right-click the video and choose “Copy video address”. Not the short slt.re link or the SLATE page link: those open a web page, not a video. If a clip is re-uploaded on SLATE, its link changes and needs pasting here again.',
      hidden: ({ parent }) => parent?.kind === 'image',
      validation: (rule) =>
        rule.uri({ scheme: ['https'] }).custom((url) => {
          if (!url) return true;
          if (/^https:\/\/([\w-]+\.)?slt\.re\//.test(url)) {
            return 'This is a SLATE page link. Right-click the video on SLATE, choose “Copy video address” and paste that instead (it ends in .mp4).';
          }
          const isVimeo = /^https:\/\/([\w-]+\.)?vimeo\.com\//.test(url);
          const isFile = /\.(mp4|webm|m4v|mov)(\?|$)/i.test(url);
          return isVimeo || isFile || 'Use the direct video file from SLATE (it ends in .mp4). Right-click the video on SLATE and choose “Copy video address”.';
        }),
    }),
    imageField({
      name: 'poster',
      title: 'Poster image',
      description: 'Optional. Shown before the video plays.',
      hidden: ({ parent }) => parent?.kind === 'image',
    }),
    imageField({
      name: 'image',
      hidden: ({ parent }) => parent?.kind !== 'image',
    }),
  ],
  validation: (rule) =>
    rule.custom((value) => {
      if (!value?.kind) return true;
      if (value.kind === 'video' && !value.videoUrl && !value.videoFile?.asset) return 'Upload a video file or add a video link, or switch the type to Image.';
      if (value.kind === 'image' && !value.image?.asset) return 'Upload an image, or switch the type to Video.';
      return true;
    }),
  preview: {
    select: {
      kind: 'kind',
      image: 'image',
      poster: 'poster',
      videoUrl: 'videoUrl',
      fileName: 'videoFile.asset.originalFilename',
    },
    prepare: ({ kind, image, poster, videoUrl, fileName }) =>
      kind === 'image'
        ? { title: 'Image', media: image }
        : { title: fileName || videoUrl || 'Video', media: poster },
  },
});

/** Paragraphs with bold, italics and links. */
export const richText = defineType({
  name: 'richText',
  title: 'Text',
  type: 'array',
  of: [
    defineArrayMember({
      type: 'block',
      styles: [{ title: 'Paragraph', value: 'normal' }],
      lists: [],
      marks: {
        decorators: [
          { title: 'Bold', value: 'strong' },
          { title: 'Italic', value: 'em' },
        ],
        annotations: [
          {
            name: 'link',
            title: 'Link',
            type: 'object',
            fields: [
              defineField({
                name: 'href',
                title: 'URL',
                type: 'url',
                validation: (rule) => rule.required().uri({ scheme: ['http', 'https', 'mailto'] }),
              }),
            ],
          },
        ],
      },
    }),
  ],
});

/** Longer text with headings and bullet lists, for the legal pages. Links may be site paths (/cookies). */
export const legalText = defineType({
  name: 'legalText',
  title: 'Text',
  type: 'array',
  of: [
    defineArrayMember({
      type: 'block',
      styles: [
        { title: 'Paragraph', value: 'normal' },
        { title: 'Heading', value: 'h2' },
        { title: 'Subheading', value: 'h3' },
      ],
      lists: [{ title: 'Bullets', value: 'bullet' }],
      marks: {
        decorators: [
          { title: 'Bold', value: 'strong' },
          { title: 'Italic', value: 'em' },
        ],
        annotations: [
          {
            name: 'link',
            title: 'Link',
            type: 'object',
            fields: [
              defineField({
                name: 'href',
                title: 'URL',
                type: 'url',
                description: 'A full address, an email as mailto:name@example.com, or a page of this site such as /privacy.',
                validation: (rule) =>
                  rule.required().uri({ scheme: ['http', 'https', 'mailto'], allowRelative: true }),
              }),
            ],
          },
        ],
      },
    }),
  ],
});
