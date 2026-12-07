import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESIGN_WIDTH, SHIFT, STRIP, strips } from './slice-shift.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('the strips cover the whole picture, side by side', () => {
  const list = strips();
  assert.ok(list[0].x <= 0);
  const last = list[list.length - 1];
  assert.ok(last.x + last.width >= 1);
  for (let i = 1; i < list.length; i += 1) close(list[i].x, list[i - 1].x + list[i - 1].width);
});

test('the middle strip is centred and still; the others move apart, mirrored', () => {
  const list = strips();
  const middle = list.find((strip) => strip.n === 0);
  close(middle.x + middle.width / 2, 0.5);
  close(middle.dx, 0);
  const right = list.find((strip) => strip.n === 1);
  const left = list.find((strip) => strip.n === -1);
  close(right.dx, SHIFT * STRIP);
  close(left.dx, -right.dx);
});

test('on the studio frame the strips are 600px and move 300px', () => {
  close(STRIP * DESIGN_WIDTH, 600);
  close(strips()[0].width * DESIGN_WIDTH, 600);
  close(strips().find((strip) => strip.n === 1).dx * DESIGN_WIDTH, 300);
});

test('a moved strip never shows past the picture edge', () => {
  // Moved away from the middle, each outer strip shows picture from nearer the middle, so
  // what it draws at the edge of the frame is still picture.
  for (const strip of strips()) {
    const from = Math.max(0, strip.x) - strip.dx;
    const to = Math.min(1, strip.x + strip.width) - strip.dx;
    if (to <= from) continue;
    assert.ok(from >= -1e-9 && to <= 1 + 1e-9, `strip ${strip.n} reads ${from}..${to}`);
  }
});
