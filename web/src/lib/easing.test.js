import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LANDED_SHARE, cubicBezier, easingFrom, parseCubicBezier, timeToReach } from './easing.js';

const close = (actual, expected, tolerance = 1e-3) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not close to ${expected}`);

test('reads a cubic-bezier string', () => {
  assert.deepEqual(parseCubicBezier('cubic-bezier(0.118, 0.085, 0, 1)'), [0.118, 0.085, 0, 1]);
  assert.deepEqual(parseCubicBezier(' cubic-bezier(0.19,1,0.22,1) '), [0.19, 1, 0.22, 1]);
  assert.equal(parseCubicBezier('ease'), null);
  assert.equal(parseCubicBezier(''), null);
});

test('starts at 0, ends at 1 and clamps outside', () => {
  const ease = cubicBezier(0.118, 0.085, 0, 1);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  assert.equal(ease(-1), 0);
  assert.equal(ease(2), 1);
});

test('linear control points give a straight line', () => {
  const ease = cubicBezier(0.25, 0.25, 0.75, 0.75);
  for (const t of [0.1, 0.33, 0.5, 0.9]) close(ease(t), t);
});

test('matches the browser for CSS ease (0.25, 0.1, 0.25, 1)', () => {
  // Reference values of the CSS `ease` keyword.
  const ease = cubicBezier(0.25, 0.1, 0.25, 1);
  close(ease(0.25), 0.4094, 2e-3);
  close(ease(0.5), 0.8024, 2e-3);
  close(ease(0.75), 0.9604, 2e-3);
});

test('never goes backwards', () => {
  const ease = cubicBezier(0.118, 0.085, 0, 1);
  let last = 0;
  for (let t = 0; t <= 1; t += 0.01) {
    const value = ease(t);
    assert.ok(value >= last - 1e-9);
    last = value;
  }
});

test('falls back when the curve cannot be read', () => {
  close(easingFrom('nonsense', 'cubic-bezier(0.25, 0.25, 0.75, 0.75)')(0.4), 0.4);
  close(easingFrom('', '')(0.4), 0.4);
});

test('finds when a motion has covered a share of the way', () => {
  const ease = cubicBezier(0.118, 0.085, 0, 1);
  const at = timeToReach(ease, LANDED_SHARE);
  close(ease(at), LANDED_SHARE, 2e-3);
  assert.ok(at > 0 && at < 1);
});

// The curve lives in one place. A copy pasted into a stylesheet or script would not follow
// a change to it, so this fails as soon as one appears.
test('the motion curve is only written in variables.css', () => {
  const src = fileURLToPath(new URL('..', import.meta.url));
  const variables = readFileSync(join(src, 'styles/common/variables.css'), 'utf8');
  const curve = /--ease-out:\s*([^;]+);/.exec(variables)?.[1].trim();
  assert.ok(parseCubicBezier(curve), '--ease-out is a cubic-bezier in variables.css');
  const numbers = parseCubicBezier(curve).join(',');

  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(js|css|astro)$/.test(name) && !name.endsWith('.test.js')) files.push(path);
    }
  };
  walk(src);

  const copies = files.filter((path) => {
    if (path.endsWith(join('common', 'variables.css'))) return false;
    const text = readFileSync(path, 'utf8');
    const beziers = text.match(/cubic-bezier\([^)]*\)/g) ?? [];
    return beziers.some((bezier) => parseCubicBezier(bezier)?.join(',') === numbers) || /2 \*\* \(-10 \*/.test(text);
  });
  assert.deepEqual(copies, [], 'use var(--ease-out) in CSS and scripts/motion.js in scripts');
});

test('--ease-landed in variables.css matches the curve', () => {
  const variables = readFileSync(fileURLToPath(new URL('../styles/common/variables.css', import.meta.url)), 'utf8');
  const curve = /--ease-out:\s*([^;]+);/.exec(variables)?.[1];
  const landed = Number(/--ease-landed:\s*([^;]+);/.exec(variables)?.[1]);
  const right = timeToReach(easingFrom(curve), LANDED_SHARE);
  assert.ok(Math.abs(landed - right) < 0.02, `set --ease-landed to ${right.toFixed(2)}`);
});
