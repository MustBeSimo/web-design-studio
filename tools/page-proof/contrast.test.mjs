// Unit tests for the pixel contrast measurement in contrast.mjs (no browser needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureTargets } from './contrast.mjs';

const W = 20, H = 10;
// Three captures of one viewport: background everywhere, and a glyph block at x 2-9, y 2-5
// that is black in the black capture and white in the white capture.
function captures({ bg = [60, 60, 60], glyph = { black: [0, 0, 0], white: [255, 255, 255] }, region = [2, 2, 10, 6] } = {}) {
  const make = (inside) => {
    const a = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const c = x >= region[0] && x < region[2] && y >= region[1] && y < region[3] && inside ? inside : bg;
      a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; a[i + 3] = 255;
    }
    return a;
  };
  return { hidden: make(null), black: make(glyph.black), white: make(glyph.white) };
}
const rects = [{ x: 0, y: 0, w: W, h: H }];

test('white text on a dark background passes; grey text on it fails', () => {
  const c = captures();
  // One element per call: the same glyphs judged as white text and as grey text.
  const [white] = measureTargets(c.hidden, c.black, c.white, W, H, [{ key: 'white', rects, rgb: [255, 255, 255], alpha: 1 }]);
  const [grey] = measureTargets(c.hidden, c.black, c.white, W, H, [{ key: 'grey', rects, rgb: [90, 90, 90], alpha: 1 }]);
  assert.equal(white.strokes, 32);
  assert.ok(white.median > 10, `white ${white.median}`);
  assert.ok(grey.median < 2, `grey ${grey.median}`);
});

test('effective opacity is applied to the text colour', () => {
  // A parent at opacity .35 dims the black/white captures too: 13 and 102 over a background of 20.
  const c = captures({ bg: [20, 20, 20], glyph: { black: [13, 13, 13], white: [102, 102, 102] } });
  const [faded] = measureTargets(c.hidden, c.black, c.white, W, H, [{ key: 'faded', rects, rgb: [255, 255, 255], alpha: 0.35 }]);
  assert.equal(faded.strokes, 32);
  assert.ok(faded.median > 3 && faded.median < 4.5, `faded ${faded.median}`);
});

test('a background that changed between captures is not taken for letter strokes', () => {
  // Video or canvas frames that differ in colour, not by an even black-to-white step.
  // Every channel brightens (so only the even-step rule can reject it), but unevenly.
  const c = captures({ glyph: { black: [40, 40, 40], white: [220, 140, 220] } });
  const [r] = measureTargets(c.hidden, c.black, c.white, W, H, [{ key: 'v', rects, rgb: [255, 255, 255], alpha: 1 }]);
  assert.equal(r.strokes, 0);
  assert.equal(r.median, null);
});

test('overlapping rects count each pixel once', () => {
  const c = captures();
  const [r] = measureTargets(c.hidden, c.black, c.white, W, H, [{ key: 'o', rects: [...rects, ...rects], rgb: [255, 255, 255], alpha: 1 }]);
  assert.equal(r.strokes, 32);
});

test('text the same colour as the photo beneath it is still located and fails', () => {
  const c = captures({ bg: [128, 128, 128] });
  const [r] = measureTargets(c.hidden, c.black, c.white, W, H, [{ key: 'same', rects, rgb: [128, 128, 128], alpha: 1 }]);
  assert.equal(r.strokes, 32);
  assert.equal(r.median, 1);
});

test('a translucent layer over the text lowers the stroke peak', () => {
  // Under a header at 80% opacity, black-to-white text moves only 20% of 255 (51).
  const c = captures({ bg: [30, 30, 30], glyph: { black: [24, 24, 24], white: [75, 75, 75] } });
  const [under] = measureTargets(c.hidden, c.black, c.white, W, H, [{ key: 'u', rects, rgb: [255, 255, 255], alpha: 1 }]);
  const [open] = measureTargets(...Object.values(captures()), W, H, [{ key: 'o', rects, rgb: [255, 255, 255], alpha: 1 }]);
  assert.equal(under.peak, 51);
  assert.equal(open.peak, 255);
});

test('pixels inside two measured elements are left out as ambiguous', () => {
  const c = captures();
  const left = [{ x: 0, y: 0, w: 6, h: H }], right = [{ x: 4, y: 0, w: W - 4, h: H }];
  const [a, b] = measureTargets(c.hidden, c.black, c.white, W, H, [
    { key: 'a', rects: left, rgb: [255, 255, 255], alpha: 1 },
    { key: 'b', rects: right, rgb: [255, 255, 255], alpha: 1 },
  ]);
  // The glyph block spans x 2-9: a alone owns x 2-3, b alone owns x 6-9; x 4-5 is shared.
  assert.equal(a.strokes, 8);
  assert.equal(b.strokes, 16);
});
