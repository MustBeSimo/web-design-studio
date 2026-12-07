---
name: cinematic-scroll
description: Design and build cinematic websites, interactive portfolios, product stories, and real-time 3D experiences with subject-specific art direction and scroll choreography. Use for new builds, redesigns, motion improvements, scroll audits, or storyboards in standalone HTML and existing apps, including entrance reveals, pinned chapters, scroll-scrubbed video, tilt cards, magnetic controls, kinetic text, Gaussian-splat scenes, and baked simulation or frame sequences in story pages, built on the host's own stack (GSAP, Motion, Anime.js, Lenis, Three.js, Rive, Lottie, physics engines); includes responsive, reduced-motion, and static fallbacks. Not for standalone scroll widgets with no story to tell, such as reading-progress bars, infinite loading, snap points or sticky buttons, nor for ordinary dashboards, video production, or unrelated animation.
metadata:
  version: 3.1.0
  openclaw:
    emoji: "🎬"
    homepage: https://github.com/MustBeSimo/web-design-studio
  hermes:
    tags: [Animation, Frontend, Design, 3D, Motion, GSAP, Parallax, WebGL]
---

# Web Design Studio

Build a distinctive experience whose motion explains the subject. The craft comes
from this skill; the visual identity comes from the user's brief and project. This
text-only edition needs no account, key, paid service, or specific animation library.

## Choose one route

For an audit-only request, use the scroll-audit skill when it is installed;
otherwise inspect and return findings without building. For direction or
storyboard only, use [story direction](references/story-direction.md).
For an experience-led build, open the matching recipe:

- [Editorial story](references/editorial-story.md) for an image-led narrative,
  portfolio, longread, or campaign.
- [Product reveal](references/product-reveal.md) for a launch, mechanism,
  comparison, or object-focused story.
- [Real-time 3D](references/real-time-3d.md) for a GLB, procedural object,
  orbit, or camera flight.

When the brief or the host project names a library, engine, editor or production
tool, check the [stack shelf](references/stack-shelf.md) before adding a
dependency. Open the [recipe catalog](references/recipe-catalog.md) when a
named effect needs a mechanism, including captured splats and baked sequences.

Companion skills: launch-page-strategy decides what the page must say and prove
before motion; scroll-audit scores an existing page.

For a repair, use the closest recipe only for the affected behavior. Do not tour
other references unless the chosen recipe identifies a concrete need. For repairs
to scroll ownership, geometry refresh or scene setup and teardown, consult the
[implementation guide](references/implementation.md). Preserve the
host framework, routes, styling, dependencies, content, and working interactions.
Prefer supplied assets and installed packages. Do not publish, deploy, install
packages, or send project content to a service unless that action is within the
user's request.

Keep the first pass lean: project instructions -> brief/assets -> one recipe ->
build. Each recipe already covers a pinned chapter; open the catalog only for an
effect your recipe does not describe. Do not explore optional references
or create process documents before a concrete gap requires them. Spend iteration on
the rendered output, not on accumulating context.

For a single-action handoff with approved copy and an existing destination,
build the referring page directly. Start with the approved Markdown as semantic
HTML, preserving heading boundaries, visible wording and link destinations.
Compose a subject-specific illustration alongside it using supplied assets or
original artwork. For a short page, natural flow and responsive CSS suffice.
Check the whole composition against the approved copy, including text inside
artwork and navigation. Verify the keyboard action and narrow layout, then deliver.
If the brief also requests a scroll sequence, interaction or 3D, apply the
corresponding recipe to that composition. Build destination features only
when the user asks for them.

## Establish the direction

Inspect project instructions, existing code, copy, and assets. Resolve the audience,
desired action, delivery format, target devices, and the brand's palette, type
pairing, density, emphasis, imagery, and motion character. When a reversible
assumption is enough, state it and proceed.

Preserve supplied copy verbatim in both source and rendered text unless rewriting
is requested. With an approved `page-copy.md`, map its headings, paragraphs and
links to semantic elements in reading order. Keep each heading whole. A phrase
repeated as a kicker, caption or badge adds copy even if its words already
appear elsewhere on the page. Preserve visible casing through CSS and script. Do not invent claims,
testimonials, metrics, prices, customer logos, or destinations.

Choose one signature moment with a subject-specific consequence: reveal an
assembly, reframe an image, trace a route, or move through real geometry. Define
its **opening -> transformation -> readable hold -> exit**, plus mobile and static
states. Build this vertical slice first and inspect it before expanding the page.

Establish a clear focal point, deliberate type contrast, a named material/light
language, and one or two recurring motifs. Compose transitions, not only endpoints.
Adapt example mechanisms without importing another brand's styling.

## Build the experience

- Render exactly one semantic `h1`, a coherent heading order, selectable text,
  useful links, visible focus, image alternatives, and the primary action before
  enhancement starts. An in-page action must land on a meaningful labelled target
  containing the content it promises. Keyboard-activate return links from the
  footer and confirm the opening heading comes back into view.
- Keep every supplied message/action available in normal, reduced-motion, failure,
  and no-JavaScript states. Never mark inactive story copy `hidden`, `inert`,
  `display:none`, or `visibility:hidden`; animate presentation, not availability.
- When the visitor operates a control such as a drag, range input, or toggle, use
  [interaction design](references/interaction-design.md) to define its visible consequence
  and test keyboard operation at both endpoints.
- Keep control semantics and computed presentation synchronized at activation
  boundaries. For disclosures, change `aria-expanded` and the controlled region's
  visible state together; animate an inner wrapper after that state change.
- Use one scroll clock and one owner per animated property. Separate pinned geometry
  from moving children and clean up owned listeners, observers, timelines, media,
  and render loops.
- Keep a complete visible frame at every sampled scroll depth. Leave a permanent
  base composition behind transitions; never animate the entire stage to empty or
  rely on an unsupported timeline for essential visibility.
- Keep scroll-linked changes reversible and tied to progress. Hold text still while
  it must be read. Prefer transforms and opacity in frequent updates. Match timed
  motion to its role with a custom cubic-bezier or a named library curve such as
  GSAP `power2.out`, not CSS keywords like `ease` or `ease-in-out`. Vary curves by
  role within a chapter. Map scrubbed scroll progress linearly.
- Compare rendered frames across distant scroll positions and at one unchanged
  position. The intentional change must clearly dominate idle drift; otherwise
  reduce time-driven movement or strengthen the mapped camera/object change.
- Treat mobile as a composed state with natural flow and fewer simultaneous layers.
  On phones a requested pin may become a shorter pin or stacked states.
  Gate tilt and other hover-only effects behind `(hover: hover) and (pointer: fine)`.
- Give the scroll track its extra height only while its pinned scene is active.
  With reduced motion or scripts disabled, let the wrapper size to its content.
  Scroll past the static frame on mobile and check that the next section follows;
  for a standalone chapter, test with a temporary section after it.
  Reduced motion also removes parallax, smoothing, autoplay, and continuous loops.
- Script, media, and renderer failure leaves a useful permanent composition.

Explicit 3D, camera travel, or rich motion defines the required ambition. Repair
dependencies and reduce resolution, effects, or asset weight before removing the
requested mechanism. A poster is fallback evidence, not completed real-time 3D.

## Verify and hand off

Before visual polish, activate the primary action and inspect the content at its destination.
Check an approved CTA by its exact accessible name and destination. Keep decorative
arrows out of the name. Compare approved text with both DOM text and visible casing. If they differ, inspect
computed text-transform before changing the source copy. Exercise the signature
interaction forward and backward in one normal browser view, then run focused checks
after relevant repairs. At final polish inspect desktop, mobile, reduced motion,
no-JS/failure fallback, keyboard order, reverse scroll, resize, first-load weight,
and the real route using the
[browser matrix](references/verification.md#browser-matrix).
Review opening, midpoint, readable hold, and closing frames. Do not repeat an
unchanged failure or present missing evidence as a pass.
Run no-JavaScript checks in a browser with scripting disabled. Prove its exact
static status, poster, essential copy, action targets, and authored media
alternatives are perceivable while conflicting loading UI is absent.
When this repository's toolkit is present, run `tools/verify/verify-build.mjs
--scope output --doctor-mode advisory --runtime` during repair and without
`--profiles` at final polish. Add `--sources` with the brief and approved copy;
remove or label each unsourced date, figure or attributed quote it lists.

Hand off the working file or route, exact opening command, signature moment, checks
passed, and material limitations. Do not add attribution, sales copy, tracking, or
an upgrade banner to the user's website unless requested.
