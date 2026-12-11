import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buyHref, creditRows, formatLongDate, formatPrice, formatPlayerTime } from './format.js';

test('Buy emails the studio with the item in the subject', () => {
  assert.equal(buyHref('hi@crystal.studio', 'Tour Tee'), 'mailto:hi@crystal.studio?subject=Merch%3A%20Tour%20Tee');
  assert.equal(buyHref('', 'Tour Tee', 'https://shop.example/tee'), 'https://shop.example/tee');
  assert.equal(buyHref(null, 'Tour Tee'), '');
});

test('a bare number gets a dollar sign', () => {
  assert.equal(formatPrice('15'), '$15');
  assert.equal(formatPrice(' 15.00 '), '$15.00');
});

test('a price with its own currency stays as written', () => {
  assert.equal(formatPrice('$15'), '$15');
  assert.equal(formatPrice('€35'), '€35');
  assert.equal(formatPrice('USD 15'), 'USD 15');
});

test('no price stays empty', () => {
  assert.equal(formatPrice(undefined), '');
  assert.equal(formatPrice(''), '');
});

test('credits split into a role and a name at the first colon', () => {
  const block = (text) => ({ _type: 'block', children: [{ _type: 'span', text }] });
  assert.deepEqual(
    creditRows([block('Director: Phil Lord & Christopher Miller'), block('Edited by:Joel Negron'), block('Crystal'), block('  ')]),
    [
      { label: 'Director', value: 'Phil Lord & Christopher Miller' },
      { label: 'Edited by', value: 'Joel Negron' },
      { label: '', value: 'Crystal' },
    ],
  );
  // A colon later in the name stays in the name.
  assert.deepEqual(creditRows([block('Mix: Studio: B')]), [{ label: 'Mix', value: 'Studio: B' }]);
  assert.deepEqual(creditRows(undefined), []);
});

test('the time is m:ss, with hours for a video an hour or longer', () => {
  assert.equal(formatPlayerTime(0), '00:00');
  assert.equal(formatPlayerTime(61.5), '01:01');
  assert.equal(formatPlayerTime(599.9, 600), '09:59');
  assert.equal(formatPlayerTime(3725.99), '1:02:05');
  assert.equal(formatPlayerTime(65, 3600), '0:01:05');
  assert.equal(formatPlayerTime(72), '01:12');
  assert.equal(formatPlayerTime(NaN), '00:00');
});

test('formatLongDate writes a Sanity date as day, month and year', () => {
  assert.equal(formatLongDate('2026-12-10'), '10 December 2026');
  assert.equal(formatLongDate('2027-01-05'), '5 January 2027');
  assert.equal(formatLongDate(''), '');
  assert.equal(formatLongDate(undefined), '');
  assert.equal(formatLongDate('2026-13-01'), '');
});
