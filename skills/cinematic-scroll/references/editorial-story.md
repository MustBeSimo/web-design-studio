# Editorial story recipe

Use for an image-led campaign, portfolio, essay, or branded longread.

Before building, name the focal asset, display/body contrast, material and light,
one or two motifs, and hardest transition frame. Keep the reading column stable
while imagery changes. Derive fonts, colors, density, imagery, and emphasis from
the brief rather than a reference brand.

1. Extract the supplied headline, body, captions, assets, action, and required
   order. Keep factual copy unchanged unless rewriting is requested. When an
   illustrated explanation names a subject but supplies no reporting, explain what
   the reader can see in the illustration. For a photographic sequence supplied
   without captions, keep the page as silent as the photographer left it: describe
   each image in its alternative text and add no visible captions. Source dates, places, attributed quotations and
   historical claims before using them. If the interaction needs an example
   record, label that record illustrative where the reader encounters it.
2. For an illustrated explanation, frame the relationship the reader will
   follow beside or beneath the opening title. Check the first viewport on
   mobile and desktop: can the reader see both the subject and what to look
   for? A deliberate later reveal can open on a revealing detail instead.
3. Build the hero and signature beat first. Keep title and message in semantic HTML.
   Let the focal image, mask, crop, layered depth, or authored diagram carry motion
   while the reading column holds.
   Default to a relative track with a `100svh` sticky stage and normal-flow beats;
   make the stage relative and stack the same content on mobile/reduced motion.
   On narrow screens with motion allowed, a registered pair may keep a short pin
   (see narrow screens below); reduced motion always uses normal flow.
4. Derive one progress value from real section geometry. Map the signature state
   from it so reverse scroll retraces the change. For an explanatory diagram,
   derive labels and readouts from the depicted state. Scrub across each label
   change in both directions: when the label first says two parts have met,
   their rendered edges should already touch. Hold the completed frame.
5. Keep a complete base composition visible beneath transitions. Transform child
   layers; never fade the whole stage. Inspect 0/33/66/100%, hold, and reverse path.

With no installed motion library, use one scheduled scroll update and CSS variables
or chapter classes. Avoid experimental scroll timelines for essential visibility
unless the project's supported browsers already prove them.

Complete remaining beats with composition that suits their content: image scale,
alignment, or text measure may change while typography, spacing, emphasis, material,
and motifs retain coherence. Free-flow reading sections need no decorative pin.

On narrow screens, stack image and copy in the intended reading order and remove
pins by default. Keep a shorter pin only when the meaning depends on two states
sharing one frame, such as a registered before-and-after pair, and motion is allowed.
Reduced motion shows the best explanatory frame in normal flow.
Without JavaScript, all copy, images, navigation, and the primary action remain.

An image-led page is mostly image weight. Size and encode each photograph, keep
first-viewport photographs eager and lazy-load offscreen ones, as
[media weight](implementation.md#media-weight) describes, and report the first-load
transfer.

Accept only when the story order and supplied facts are complete; opening, midpoint,
hold, and close are composed; Tab order reaches every link and control in story
order, and the document order (what a screen reader reads) follows the story; and
the result's hierarchy, typography, material, and action belong to the brief.
