// Unit tests for the pixel contrast measurement in contrast.mjs (no browser needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeElement, measureTargets, settledRuns } from './contrast.mjs';

const W = 20, H = 10;
const GLYPH = [2, 2, 10, 6]; // x0, y0, x1, y1: 8 x 4 = 32 stroke pixels
// Four captures of one viewport. Outside the glyph every capture shows the background;
// inside it, black and white show the lettering forced to those colours and shown the
// text as rendered. bgAt lets a test vary the background per pixel.
function captures({ bg = [60, 60, 60], bgAt, glyph = { black: [0, 0, 0], white: [255, 255, 255] }, shown = [255, 255, 255], region = GLYPH } = {}) {
  const make = (pick) => {
    const a = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const back = bgAt ? bgAt(x, y) : bg;
      const inside = x >= region[0] && x < region[2] && y >= region[1] && y < region[3];
      const c = inside && pick ? (typeof pick === 'function' ? pick(back) : pick) : back;
      a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; a[i + 3] = 255;
    }
    return a;
  };
  return { hidden: make(null), black: make(glyph.black), white: make(glyph.white), shown: make(shown) };
}
const rects = [{ x: 0, y: 0, w: W, h: H }];
const measure = (c, targets) => measureTargets(c.hidden, c.black, c.white, c.shown, W, H, targets);

test('white text on a dark background passes; grey text on it fails', () => {
  const [white] = measure(captures(), [{ key: 'white', rects }]);
  const [grey] = measure(captures({ shown: [90, 90, 90] }), [{ key: 'grey', rects }]);
  assert.equal(white.strokes, 32);
  assert.ok(white.p20 > 10, `white ${white.p20}`);
  assert.ok(grey.p20 < 2, `grey ${grey.p20}`);
});

test('the rendered colour comes from the shown capture, so opacity, fill colour and filters count', () => {
  // White text at opacity .35 over a background of 20 renders as 102.
  const c = captures({ bg: [20, 20, 20], glyph: { black: [13, 13, 13], white: [102, 102, 102] }, shown: [102, 102, 102] });
  const [faded] = measure(c, [{ key: 'faded', rects }]);
  assert.equal(faded.strokes, 32);
  assert.ok(faded.p20 > 3 && faded.p20 < 4.5, `faded ${faded.p20}`);
});

test('a line partly over a matching background fails on its worst fifth', () => {
  // Black text: the first 60% of the glyph columns sit on white, the rest on black.
  const bgAt = (x) => (x < 7 ? [255, 255, 255] : [0, 0, 0]);
  const [r] = measure(captures({ bgAt, shown: [0, 0, 0] }), [{ key: 'partial', rects }]);
  assert.equal(r.strokes, 32);
  assert.ok(r.median > 10, `median ${r.median}`);
  assert.equal(r.p20, 1);
});

test('a background that changed between captures is not taken for letter strokes', () => {
  // Every channel brightens (so only the even-step rule can reject it), but unevenly.
  const c = captures({ glyph: { black: [40, 40, 40], white: [220, 140, 220] } });
  const [r] = measure(c, [{ key: 'v', rects }]);
  assert.equal(r.strokes, 0);
  assert.equal(r.p20, null);
});

test('overlapping rects of one element count each pixel once', () => {
  const [r] = measure(captures(), [{ key: 'o', rects: [...rects, ...rects] }]);
  assert.equal(r.strokes, 32);
});

test('pixels inside two measured elements are left out as ambiguous', () => {
  const left = [{ x: 0, y: 0, w: 6, h: H }], right = [{ x: 4, y: 0, w: W - 4, h: H }];
  const [a, b] = measure(captures(), [{ key: 'a', rects: left }, { key: 'b', rects: right }]);
  // The glyph block spans x 2-9: a alone owns x 2-3, b alone owns x 6-9; x 4-5 is shared.
  assert.equal(a.strokes, 8);
  assert.equal(b.strokes, 16);
});

test('text the same colour as the photo beneath it is still located and fails', () => {
  const [r] = measure(captures({ bg: [128, 128, 128], shown: [128, 128, 128] }), [{ key: 'same', rects }]);
  assert.equal(r.strokes, 32);
  assert.equal(r.p20, 1);
});

test('a translucent layer over the text lowers the stroke peak', () => {
  // Under a header at 80% opacity, black-to-white text moves only 20% of 255 (51).
  const [under] = measure(captures({ bg: [30, 30, 30], glyph: { black: [24, 24, 24], white: [75, 75, 75] } }), [{ key: 'u', rects }]);
  const [open] = measure(captures(), [{ key: 'o', rects }]);
  assert.equal(under.peak, 51);
  assert.equal(open.peak, 255);
});

test('antialiased edge pixels are corrected to the text colour at full coverage', () => {
  // A solid glyph (x 2-9) plus an edge column (x 10) the glyph covers by 80%: there every
  // capture blends 80% lettering with 20% background. Corrected, the edge scores like the
  // interior, so even the lowest tenth equals the solid glyph's contrast.
  const bg = [200, 200, 200], text = [80, 80, 80];
  const c = captures({ bg, shown: text });
  for (let y = GLYPH[1]; y < GLYPH[3]; y++) {
    const i = (y * W + 10) * 4;
    for (let k = 0; k < 3; k++) {
      c.black[i + k] = Math.round(0.2 * bg[k]);
      c.white[i + k] = Math.round(0.8 * 255 + 0.2 * bg[k]);
      c.shown[i + k] = Math.round(0.8 * text[k] + 0.2 * bg[k]);
    }
  }
  const [edge] = measure(c, [{ key: 'edge', rects }]);
  const [solid] = measure(captures({ bg, shown: text }), [{ key: 'solid', rects }]);
  assert.equal(edge.strokes, 36);
  assert.ok(Math.abs(edge.p10 - solid.p10) < 0.05, `edge-corrected ${edge.p10} vs solid ${solid.p10}`);
});

test('exactly one stroke pixel in five below the threshold counts as a fifth', () => {
  // A five-pixel glyph (x 2-6, y 2): black text, with the first pixel over black.
  const bgAt = (x) => (x === 2 ? [0, 0, 0] : [255, 255, 255]);
  const [r] = measure(captures({ bgAt, shown: [0, 0, 0], region: [2, 2, 7, 3] }), [{ key: 'five', rects }]);
  assert.equal(r.strokes, 5);
  assert.equal(r.p20, 1);
});

test('with a CSS colour, text is judged on it over the real background, not on blended pixels', () => {
  // #666a60 on #f2f2e9 is 4.91:1; the shown pixels read about 10 levels lighter, as
  // antialiased 12px text did on the showcase home (measured 4.35-4.49).
  const c = captures({ bg: [242, 242, 233], shown: [112, 116, 106] });
  const [css] = measure(c, [{ key: 'css', rects, css: [102, 106, 96, 1] }]);
  const [pixels] = measure(c, [{ key: 'pixels', rects }]);
  assert.ok(Math.abs(css.p20 - 4.91) < 0.02, `css ${css.p20}`);
  assert.ok(pixels.p20 < 4.5, `pixels ${pixels.p20}`);
});

test('when the shown letters differ from the CSS colour, the shown pixels decide', () => {
  // A veil, mask or ::first-line colour: CSS says #666 but the letters render #b8b8b8.
  const c = captures({ bg: [255, 255, 255], shown: [184, 184, 184] });
  const [r] = measure(c, [{ key: 'veil', rects, css: [102, 102, 102, 1] }]);
  assert.ok(r.p20 < 2.2, `veiled ${r.p20}`);
});

test('each measurement reports its colour gap, so a pixel-path verdict can be traced', () => {
  // The veil case above: CSS #666 rendered #b8b8b8 on white is a gap of 82 levels, a little
  // over half the 153-level distance between the CSS colour and the background.
  const c = captures({ bg: [255, 255, 255], shown: [184, 184, 184] });
  const [r] = measure(c, [{ key: 'veil', rects, css: [102, 102, 102, 1] }]);
  assert.equal(r.path, 'pixels');
  assert.equal(r.gap, 82);
  assert.ok(Math.abs(r.gapRel - 82 / 153) < 0.001, `gapRel ${r.gapRel}`);
});

test('a step that catches only a sliver of the letters does not judge the element', () => {
  // The AI-card tag on the renaissance example: one step found a single stroke pixel
  // (3.4:1) between steps that found 60 and 39 (8.0:1 and 7.6:1).
  const run = (strokes, p20, opacity = 1, size = 9) => ({ opacity, strokes, p20, size });
  assert.deepEqual(settledRuns([run(60, 8.02), run(1, 3.4), run(39, 7.57)]).map((r) => r.p20), [8.02, 7.57]);
  // Steps before a reveal finished are still left out, and a small glyph that never
  // shows more than a few pixels is still judged.
  assert.deepEqual(settledRuns([run(40, 2.0, 0.5), run(40, 6, 1)]).map((r) => r.p20), [6]);
  assert.deepEqual(settledRuns([run(9, 3.57), run(9, 7.66)]).map((r) => r.p20), [3.57, 7.66]);
  // Stroke pixels grow with the square of the size: a header that shrinks from 32px to 16px
  // on scroll shows a quarter of the pixels, and its small steps still judge it.
  assert.deepEqual(settledRuns([run(1548, 3.03, 1, 32), run(325, 3.03, 1, 16)]).map((r) => r.size), [32, 16]);
  // The few-pixel floor scales the same way: a short label that halves in size and keeps
  // its density is still judged at the small size (review of #121), while a same-size
  // sliver of a short label is not.
  assert.deepEqual(settledRuns([run(12, 6, 1, 32), run(3, 2, 1, 16)]).map((r) => r.p20), [6, 2]);
  assert.deepEqual(settledRuns([run(12, 6, 1, 16), run(3, 2, 1, 16)]).map((r) => r.p20), [6]);
});

test('the verdict ignores a sliver step and still fails a shrunken label', () => {
  // Through the verdict itself, not only the helper: replacing settledRuns there with an
  // opacity-only filter fails the first element on its one-stroke step.
  const run = (strokes, p20, at, size = 9) => ({ opacity: 1, size, need: 4.5, y: 100 + at * 1000, covered: false, moved: false, peak: 200,
    exposure: 200, path: 'pixels', gap: 0, gapRel: 0, strokes, p20, median: p20, p10: p20, at });
  const el = (runs) => ({ key: 'k', label: 'label', text: 'AI', ariaHidden: false, fixed: false, runs });
  const sliver = judgeElement(el([run(60, 8.02, 0.1), run(1, 3.4, 0.2), run(39, 7.57, 0.3)])).result;
  assert.equal(sliver.pass, true);
  assert.equal(sliver.p20, 7.57);
  const shrunk = judgeElement(el([run(12, 6, 0.1, 32), run(3, 2, 0.2, 16)])).result;
  assert.equal(shrunk.pass, false);
  assert.equal(shrunk.size, 16);
});
