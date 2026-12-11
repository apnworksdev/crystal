import assert from 'node:assert/strict';
import { test } from 'node:test';
import { richTextToHtml } from './format.js';
import { legalDefaults } from './legal-defaults.js';

test('the starting legal text links the email when there is one', () => {
  const { privacy, cookies } = legalDefaults('studio@example.com');
  assert.match(richTextToHtml(privacy.content), /href="mailto:studio@example.com"/);
  assert.match(richTextToHtml(cookies.content), /href="mailto:studio@example.com"/);
  assert.match(richTextToHtml(cookies.content), /href="\/privacy"/);
});

test('the starting legal text has no email link without an email', () => {
  const { privacy, cookies } = legalDefaults('');
  assert.doesNotMatch(richTextToHtml(privacy.content), /mailto:/);
  assert.doesNotMatch(richTextToHtml(cookies.content), /mailto:/);
});

test('every block and span has a unique key, as Sanity needs', () => {
  for (const page of Object.values(legalDefaults('a@b.co'))) {
    const keys = page.content.flatMap((block) => [block._key, ...block.children.map((child) => child._key)]);
    assert.equal(new Set(keys).size, keys.length);
  }
});

test('headings come out as h2 and h3', () => {
  const html = richTextToHtml(legalDefaults('').privacy.content);
  assert.match(html, /<h2>Who is responsible<\/h2>/);
  assert.match(html, /<h3>When you email us<\/h3>/);
});
