import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBands, updateBands, audioLevel } from './wordmark.js';
import { createRandomSpectrum } from './sound-level.js';

// A seeded random, so the stand-in spectrum is the same every run.
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

test('the stand-in spectrum moves every band of the wordmark', () => {
  const random = seeded(7);
  const source = createRandomSpectrum({ random });
  const bins = new Uint8Array(1024);
  const bands = createBands();
  const smoothed = new Array(7).fill(0);
  const seen = { bass: [0, 0], mid: [0, 0], treble: [0, 0] };
  for (let frame = 0; frame < 60 * 12; frame += 1) {
    source.fill(bins, frame / 60);
    updateBands(bands, { bins, sampleRate: source.sampleRate, minDb: -100, maxDb: -30 });
    [0, 3, 6].forEach((i, n) => {
      const name = ['bass', 'mid', 'treble'][n];
      const swing = audioLevel(bands, smoothed, i);
      seen[name][0] = Math.min(seen[name][0], swing);
      seen[name][1] = Math.max(seen[name][1], swing);
    });
  }
  assert.ok(bands.active, 'reads as sound playing');
  for (const [name, [lo, hi]] of Object.entries(seen)) {
    assert.ok(hi - lo > 0.4, `${name} swings (${lo.toFixed(2)} to ${hi.toFixed(2)})`);
  }
});
