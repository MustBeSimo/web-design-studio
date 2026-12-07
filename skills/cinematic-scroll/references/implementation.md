# Implementation

## Preserve the host project

Use the installed framework, routing, design tokens, scroll provider, and animation
library. Integrate at a real component or route. Add a dependency only when the
project lacks the required capability and the user has accepted the tradeoff.

For a standalone concept, one HTML file with inline styles and a small script is a
good default. If it imports modules or media, serve it over local HTTP and state that
requirement in the handoff.

## Progressive enhancement

The initial document should already contain the complete reading order and primary
action. Attach motion after dependencies, fonts, media dimensions, and geometry are
ready. Avoid a global initial state that hides all content before setup succeeds.
Before enabling a pin, wait for the font faces its chapter uses
(`document.fonts.load`) with a bounded timeout. A chapter visible at startup can
still pin when its fonts and geometry are ready before first paint. If they arrive
after the visitor has reached the chapter, or never, keep that chapter in normal
flow for this visit rather than inserting a pin spacer under the reader.

Use a small enhancement boundary for each scene:

1. detect capability and motion preference;
2. initialize only the supported branch;
3. store owned listeners, observers, timelines, and frame handles;
4. clean up only those owned resources;
5. restore the static composition when the branch changes or fails.

In server-rendered frameworks, the server cannot know the visitor's motion,
pointer or viewport preference. Render the default branch's markup first and
switch branches in an effect after hydration, so server and client markup match.
Reading `matchMedia` during render causes a hydration mismatch.

## Scroll ownership

Use one scroll clock. Reuse an existing smooth-scroll instance and do not add a
second smoothing layer. Native scroll is often the best choice for modest effects.

Each animated property should have one owner. When entrance, parallax, and pointer
tilt all affect an element, nest wrappers so they do not overwrite the same transform.
Keep the pin shell responsible for layout and animate a child inside it.

Keep chapter copy readable through every pin handoff. Let the outgoing text
scroll away with its section and the incoming text arrive with the next one;
do not fade the copy layer to zero before release or hold it invisible before
the next pin starts. Fade decorative layers instead. A brief image-only beat
is a choice; a stretch where neither chapter can be read is a dead zone.

Read geometry outside frequent write loops. Refresh after fonts, images, containers,
or viewport dimensions change. Do not refresh on every scroll event. Observe the
chapter's content wrapper, not the pin spacer or pinned element, whose size changes
the refresh itself causes. Use the host's single refresh owner when it has one, at
most once per frame. To prove a jump is fixed, hold input still and check that the
chapter headline keeps its on-screen position within a few pixels across the change,
at the pin's start and halfway through; if the headline rewraps or moves by design,
track a stable landmark such as the chapter's top edge instead. Record the trigger's
start and end before and after.

The browser jumps to a URL's #anchor before pins, split text and media add height
above it, so a deep link lands on an earlier chapter. When a fresh load opens at a
chapter's hash, re-land on it whenever the document height changes, and stop at the
reader's first scroll, tap or key press, at any hash change, or after a few seconds.
Leave other anchors, such as skip links, to the browser, and do not re-land on the
hash after a history or reload navigation, which restores the reader's own place.
That restore can land early on pinned pages for the same reason, so check it too.
Open each chapter link from a fresh load to check it.

## Responsive behavior

On narrow or coarse-pointer devices:

- keep important content in natural flow;
- shorten translations and pinned distances;
- reduce simultaneous layers;
- disable hover-only effects;
- keep controls reachable without precision gestures;
- ensure fixed overlays do not cover navigation or the final action.

For reduced motion, remove continuous movement and scroll hijacking rather than
merely changing durations to zero. Make the settled state visible and preserve the
same content and destination links.

## Media weight

A poster can paint quickly while a film downloads megabytes behind it, so measure
first-load transfer with the cache disabled at desktop and phone widths, not only
paint time, and report it in the handoff.

- Keep images in the first viewport eager, with explicit dimensions, and give the
  likely largest one `fetchpriority="high"`. Lazy-load images below the first
  viewport or inside a closed menu, dialog or disclosure.
- Size stills to their largest rendered width and prefer AVIF or WebP with a
  fallback. Aim for roughly 500 KB of images per chapter on desktop and 200 KB on
  phones.
- Decide whether a device gets video at all before attaching any source; a branch
  served stills never acquires one. When phones do play video, encode a shorter,
  smaller version and choose the source before setting `src`. Use `preload="none"` with a poster, start playback only in view, and skip
  autoplay when the visitor asks to save data.

## Failure states

Media, module, and renderer failures need designed outcomes. Reserve aspect ratios,
show a useful poster or styled background, keep explanatory text above the failure,
and bound loaders so they cannot cover the page indefinitely.
