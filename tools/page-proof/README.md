# page-proof — runtime evidence for a cinematic build

The [doctor](../cinematic-doctor/) grades the **static contract** (taste, perf
budget, a11y, mobile, 3D — 0–100, CI-blockable). `page-proof` answers the
question static analysis can't: **does the page actually run, and what does it
look like?** It opens the page in headless Chromium, scrolls through it,
collects every console error / uncaught exception / failed request, and writes
screenshots at each scroll depth.

Built for agent loops: build → `doctor` (contract) → `page-proof` (runtime +
eyes) → fix → repeat. An agent reads `proof.json` for the verdict and *looks at
the shots* before calling a build done.

```bash
npm i -D playwright-core        # once; any Chrome/Chromium works as the binary
node tools/page-proof/proof.mjs examples/noir/index.html
node tools/page-proof/proof.mjs http://localhost:3000/flagship --wait 8000
```

| Flag | Default | Notes |
|---|---|---|
| `--sweep` | off | sample the document every 5%, save a JPEG per stop and log consecutive gaps as `story-copy` advisories |
| `--shots 0,0.33,0.66,1` | 4 depths | scroll fractions to screenshot |
| `--out .page-proof/` | | shots + `proof.json` land here |
| `--wait 1200` | ms | settle per shot — use `6000+` for WebGL under software GL |
| `--viewport 1440x900` | | size; run a second pass at `390x844` for mobile |
| `--browser <path>` | auto | also honors `$CHROME_PATH`; auto-detects Playwright/Puppeteer caches and system Chrome |
| `--mobile` | off | touch + mobile browser context; combine with `--viewport 390x844` |
| `--reduced-motion` | off | emulate the preference before navigation, then hold each shot idle for 800 ms and report motion still running (infinite animations, transform/opacity changes, a `requestAnimationFrame` loop that changes pixels, playing video, other pixel changes) and transforms that follow a scroll step, as advisory `reduced-motion` findings. A frame loop that changes nothing visible, such as ScrollTrigger's, is ignored, and so is small fixed or sticky chrome (under a quarter of the viewport) that reports scroll position, such as progress bars, chapter rails and custom scrollbars. Pixel change is not attributed to animation when the page's text changed during the idle window |
| `--no-js` | off | disable page scripts to inspect the static fallback |
| `--first-load` | off | record first-load transfer after the network goes quiet (see below) |
| `--fps` | off | drive a steady 6 s scroll and report average fps and the share of frames over 34 ms. DOM pages only: headless software GL makes WebGL numbers unrepresentative |
| `--check-layout` | off | detect overflow, broken visible images and hidden `[data-proof-essential]` elements; in no-JS and reduced-motion runs, also an h1 that exists but is not readable (a page with no h1 passes unless combined with `--check-showcase` or `--single-h1`) |
| `--check-showcase` | off | with `--check-layout`: require a readable h1 in no-JS and reduced-motion runs, at least one visible link, and an existing target for every in-page `#fragment` link |
| `--single-h1` | off | with `--check-layout`: require exactly one h1 |
| `--require-webgl-frame` | off | fail unless a visible canvas receives a WebGL draw to the screen within 30 s, so a static poster cannot stand in for a 3D scene |

**Exit codes:** `0` clean · `1` runtime errors found · `2` couldn't run
(no browser / no playwright-core / launch unavailable). HTTP 4xx/5xx responses
fail, including missing media. Some failures are advisory rather than errors: an
aborted request for a video file (`ERR_ABORTED`, common during seeking; the rule checks
the extension and error, not intent), a script blocked by the page's policy in a
`--no-js` run, and the cases below. Verify codecs in branded Chrome.
A web font that has not finished loading after 10 s does not fail the run: the shot
is captured without waiting for it and reported as a `fonts` advisory. The main screenshot
call (after that font wait) allows 90 s, because heavy WebGL under software rendering on a
shared runner can exceed Playwright's 30 s default; a page that never renders still fails.
A page that declares no icon makes the browser request `/favicon.ico` on its own; a 404
there is reported as a `favicon` advisory, not a runtime error. An icon the page declares
is an authored asset, so a missing one still fails.

The sweep compares viewport frames up to about three seconds per stop. A blank
stop gets the full reveal window. Each entry in `proof.json` records a copy
excerpt or null, whether frames matched, and the screenshot. A stop with no
captured frame gets a `sweep-incomplete` advisory and breaks a blank run. Inspect consecutive
gaps for intentional image beats or ghosted copy. Canvas text, image lettering,
occlusion and text contrast require visual review. A page without document
scroll travel is sampled once.

With `--first-load`, `proof.json` records `firstLoad` before any scrolling, once the
network has been quiet for 2 s: no request started, no byte received and none still
waiting for its first byte. It records the HTTP(S) bytes observed by that cutoff
(including redirects, and what has arrived for requests still in flight), the request
and in-flight counts, the wait, and the five largest requests. A compressed download still
in flight whose wire size Chrome has not yet reported is counted as `unmeasured` rather than
at its decoded size. At 15 s it stops and sets
`capped`, since a stream may never go quiet; media first requested after the quiet window
is still missed. The CLI prints the total and the largest one; the matrix, and so
`verify-build --runtime`, measures desktop and mobile and says when a profile was cut off.
Transfer is measured only for pages served over HTTP(S). Use it for
the skills' media-weight check. It records no LCP: page-proof forces software rendering for
repeatable CI, which delayed the showcase home's LCP from about 0.4 s to 3 s, so measure LCP
with Lighthouse's mobile preset in a browser with hardware rendering.

## Text contrast on rendered pixels

```bash
npm run proof:contrast -- http://localhost:3000
node tools/page-proof/contrast.mjs ./index.html --mobile --json contrast.json
```

Automated checkers such as axe-core leave text over gradients, images, video and
overlapping layers undecided: on the Next.js template's Editions home axe decided 1 of
110 text elements. `contrast.mjs` measures that text instead. It scrolls in steps of
half a viewport (`--steps N` to override). At each settled step it pauses animations and
video and takes four viewport captures: the page as shown, then three in which only the
measured text changes (hidden, black, white) while every other text node stays hidden.
Pixels where the black and white captures differ by an even step on all three channels
are letter strokes (underlines and other decorations stay hidden), and the size of that
step gives each pixel's coverage. The hidden capture gives the real background beneath
each stroke. The text colour is the CSS colour at its effective opacity, unless a filter,
blend mode, separate fill colour or background-clipped fill changes the glyphs, or a layer
covers them, or whenever the shown letters differ from it by more than antialiasing does
(a veil, mask or `::first-line` colour): then it is read from the shown capture, corrected
for antialiasing. Browsers
blend antialiased text non-linearly, so pixel-read colours run a little light on thin
small text; the CSS colour avoids that where it is safe.

An element fails when a fifth or more of its stroke pixels fall below WCAG AA: 4.5:1, or
3:1 for text rendered at 24px or larger (18.66px bold), with transforms taken into
account. It is judged at the steps where its element opacity is highest (a finished
reveal), at the worst of those, so a translucent colour such as an inactive label at
`white/35` is judged as shown and a background that darkens on scroll is judged at its
worst. Size composes every transform (and CSS `zoom`) down to the glyph, and each step is
judged at its own size. Three cases print as REVIEW and do not fail the run: `aria-hidden`
text, which only a person can confirm is decoration; text only ever seen through a
translucent layer, measured as shown; and fixed or sticky text that passes at full opacity
but falls below AA in a dimmer state on two or more steps. It exits 1 when an element fails (0 with
`--advisory`) and prints each failure with
its worst-fifth and median contrast and scroll position; `--json` adds every step. Use
`--dark` and `--reduced-motion` for those profiles.

Left out and counted in the summary: steps where a layer covers the text (a fixed header
it scrolls under) while it is exposed at other steps, steps where script changed the text's opacity during the captures, and
generated (`::before`/`::after`), iframe and form-field text, and text inside inner scroll
panels, which the probe does not scroll. Canvas and SVG text are not
text nodes and are not seen. Pixels inside two measured elements are dropped as ambiguous.
Colours painted in `currentColor` are frozen during the captures so they do not change
with the text. Text whose element opacity peaks between 2% and 10% fails as too faint, since
no colour pair reaches 3:1 there; below 2% it is treated as never shown. A step that finds
under a quarter of the stroke pixels the element shows at its best step, size for size (a
sliver of the letters, cut off or crossed by an edge), does not judge it.

Reading a verdict: with `--json`, every step lists its `path`, `css` when the CSS colour
stood in and `pixels` when the shown letters decided, and `gap` and `gapRel`, the median
distance between the shown letters and the CSS colour, in levels and as a share of the
distance between that colour and the background. Plain text measures a `gapRel` under
0.08 (system and web fonts, any smoothing, fractional translation) and a 10% veil about
0.12. Text in a layer whose scale changes with scroll can render soft at some steps: on
the renaissance example, captions inside a figure column that swells on entry measured
0.1 to 0.25 with a lower `peak` at those steps, and are judged as rendered. A fixed scale
did not soften text in calibration. Scale the picture, not the layer that holds its caption.

Known limits: it is advisory evidence, not certification. A faint veil (under about
10% white or black) over text within a few levels of the threshold can pass: thin text
never fills a pixel, so its black-to-white step cannot tell antialiasing from a light veil. Steps are half a viewport apart,
so a state that lasts less than that can be missed (use `--steps`). Captures are at
device pixel ratio 1. The fifth-of-strokes, covered-layer and faint-text rules are
heuristics, each covered by the tests in `contrast.test.mjs` and
`contrast.browser.test.mjs`; read a surprising verdict with `--json`, which lists every
step.

## Final evidence matrix

```bash
npm run proof:matrix -- ./index.html
node tools/page-proof/matrix.mjs http://localhost:3000 --out .page-proof/story --shots 0,0.2,0.5,0.8,1
```

Runs desktop, mobile, desktop reduced motion, mobile reduced motion, and no-JS
profiles in separate browser contexts. Each writes screenshots and a `proof.json`;
the output root contains `matrix.json`. Exit 0 means every profile produced clean
evidence, 1 means a runtime/layout failure, 2 means evidence is missing. A failed
profile cannot be hidden by passing profiles. CLI output links to each report;
inspect its errors and screenshots for the actual cause.

Use `data-proof-essential` only on content that must stay visible at every sampled
depth (for example a persistent CTA); not on intentionally timed reveals. Automated
layout checks are deliberately limited. No-JS screenshots do not automatically
certify content completeness, and emulated mobile Chromium does not certify Safari.
Inspect shots and exercise keyboard, reverse scroll, preference changes, and resize
as required by the build. Choose extra sample depths around the signature moment.

What it has caught in this repo (the reason it exists): a shader precision
mismatch that failed program validation, a CDN-fetched HDR that crashed a whole
scene when unreachable, a float overshoot that crashed the final chapter, and
frame-rate-dependent damping — none visible to static checks.
