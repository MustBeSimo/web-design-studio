---
name: launch-page-strategy
description: Decide what a launch, landing or product page must say and prove before any design or motion work. Use for a landing page, launch page, waitlist, pricing page copy or conversion brief, including requests about a headline, call to action, objections, proof or "what should the page say". Establish the audience, offer, traffic context and credible evidence, then deliver a story brief for cinematic-scroll. Use for new pages or message revisions, without prescribing a visual style or inventing business facts.
metadata:
  version: 3.1.0
  openclaw:
    emoji: "📝"
    homepage: https://github.com/MustBeSimo/web-design-studio
---

# Launch page strategy

Decide what the visitor needs to understand, believe and do. This Web Design Studio
skill produces the story brief that directs the page. Strategy first, then design,
then motion. Do not begin a layout or animation merely to discover what to say.

## Direct handoff for a settled offer

When the brief already supplies one audience, one offer, the approved CTA and
destination, and identifies the available proof, finish here. A missing price,
testimonial or registration policy belongs in the editorial gaps.

1. Write a decision note with the audience and arrival context, offer, evidence,
   open questions, primary action, and indexing recommendation with its reason.
2. Compose the visitor copy from the supplied offer and proof descriptions.
   Keep their factual scope. A printable log can be described as “a printable
   log.” A link to a file does not establish whether the file is free, what its
   fields are, or what the visitor encounters after clicking. Put the approved
   link on its own line. Keep undocumented terms in the decision note. For
   example, if the brief supplies no refund policy, visitor copy must neither
   promise refunds nor declare purchases final. Preserve explicit exclusions.
3. Deliver the visitor text separately as `page-copy.md`. In chat use a heading
   `## page-copy.md` followed by a fenced Markdown block. Tell the builder to
   preserve each heading as one heading with the same visible text, casing
   and punctuation. Keep link labels and destinations exact. Compare each material
   promise, denial and disclaimer in this block to the original brief.
   If its only source is a statement about missing information, delete the
   clause. “No warranty information supplied” supports no public warranty
   statement in either direction.

For an offer that needs positioning, choices between actions, or a more
complex proof sequence, continue below.

## When this fires

- A launch, landing, product or waitlist page needs a clear argument.
- The user wants to improve a headline, call to action or pricing page copy.
- A conversion review finds competing actions, unanswered objections or weak proof.
- The user asks what the page should say before asking how it should look.

A visual repair with settled copy does not need a new strategy brief. Keep supplied
content and the requested scope intact.

## Establish the inputs

Read the project brief, existing page, supplied copy and available proof. Identify
one audience, one offer and one primary action. Competing actions of equal weight
above the fold are a defect: choose the intended next step and explain where
secondary navigation belongs without removing necessary access or legal
information.

Ask only for missing information, in one batch. Prioritise the intended action,
traffic source, offer details and evidence that would change the message. Continue
with clearly stated, reversible assumptions where possible. Do not stall the build
for preferences already established by the project. Never turn an assumption into
a customer fact or a promise.

Separate known facts, proposed wording and unresolved inputs in the brief. If a
material fact is missing, leave it explicitly unresolved and complete the parts
that do not depend on it.

## Preserve truth and identity

Never invent claims, numbers, customer names, logos, testimonials, guarantees or
prices. Use only proof whose source and permission to use are established by the
project. Keep supplied copy verbatim unless rewriting is requested, including
capitalisation, product names and legal lines. Put proposed alternatives beside
the original when a rewrite is in scope.

The brand decides voice, casing and the visual system. This skill sets no font,
colour, spacing or motion values. Do not turn a page shape into a universal style.

Use a verified number, timeframe or named outcome instead of a vague benefit when
the evidence supports it. Specificity is a reason to ask for a source, not to make
up a persuasive figure. Without a supported metric, describe the observable task
or result plainly.

## Build the argument

### Match the arrival promise

Record the traffic source and what the visitor already believes. The headline or
promise they clicked must be the promise they find on arrival. Keep the offer and
conditions consistent across that handoff. Flag a mismatch rather than compensating
for it with stronger unsupported copy.

### Choose the action and offer

State the offer in one sentence and the action as a verb plus its outcome. Clarify
what happens after the click and any supplied commitment, eligibility or cost.
A pricing page may compare options while keeping one primary decision clear.
Do not invent plan features or terms to make the options look complete.

### Put proof beside its claim

Pair each factual claim with its supporting demonstration, source, specification,
result or approved quotation. Place that pair in the same reading beat. Do not
collect unrelated proof at the bottom and expect it to justify earlier assertions.
Name evidence gaps and remove unsupported claims from proposed publishable copy.

### Answer objections in order

Identify the top three objections, or mark an unknown rather than fabricating one.
Give each objection a section that answers it with available evidence. Order those
sections by the questions visitors encounter: understanding the offer, believing it
can help, and deciding whether the next step is acceptable may require different
orders for different traffic. Do not bury a decisive condition in an FAQ.

### State the actual risk reversal

Use an existing trial, cancellation term, guarantee or other documented commitment
only when the source documents it. Preserve its conditions. Record missing
evidence in the decision note and describe the supplied service in visitor copy.
For a free or open-source tool, the deciding terms are its licence, cost, what
installing changes, data it sends and how to remove it.

## Choose the page shape

For a familiar audience with one supplied offer and destination, use the single-action shape. For other cases consult [page shapes](references/page-shapes.md). Select proof-first,
education-first, single-action or comparison and give a reason tied to the visitor.
Keep only sections that advance the decision. Set an observable acceptance check
for the brief and identify any later outcome measurement separately. A sensible
outline is not evidence that conversion will improve.

## Decide search intent

Choose noindex for time-bound offers or ad-only pages. Choose index for evergreen
offers that answer a lasting search intent, with a title, description and a
plain-language FAQ using supported answers. Record the decision and reason in the
brief. Mark the indexing directive as an implementation requirement; hiding a link
does not establish that a page is excluded from indexing.

## Output and handoff

Choose the form of `story-brief.md` from the decision the visitor faces.

- **One offer and one supplied action:** write a short decision note directly.
  In one paragraph identify the audience, arrival promise, offer and action.
  List the available proof, unresolved objections or terms, and indexing decision
  with its reason. Use the order of the approved copy below as the reading order.
  This form is complete even when the source supplies no price or testimonial.
- **Multiple offers, competing actions or a complex proof sequence:** use the
  [story brief template](references/story-brief-template.md). The
  [waitlist example](references/example-story-brief.md) illustrates how to
  document unresolved evidence.

When handing work to a builder, supply a separate `page-copy.md` containing only
visitor-facing text in reading order and Markdown links to approved destinations
or assets. Put the primary action in an actual link. Keep instructions, rationale,
assumptions, unresolved facts and placeholder quotes in `story-brief.md`.
Give the builder the page copy and approved assets with an explicit instruction to render the supplied wording and links verbatim. Check the rendered page for added or altered claims before accepting the handoff. Use the
strategy brief for editorial review. If returning everything in chat, provide
a heading `## page-copy.md` followed immediately by its own fenced Markdown block.
Before releasing the page copy, compare each sentence with the original inputs.
For every term about payment, registration or delivery, point to the exact
source wording in the editorial brief. Delete the term from visitor copy when
that wording is absent. A URL supports a link destination. A statement about
what happens after navigation requires separate evidence. With this repository's
toolkit, `node tools/check-claims.mjs page-copy.md --source <input>` lists
figures, dates and quotes that no input supplies.
Read the brief once from the builder’s perspective. Can they identify the approved
CTA destination, find each proof asset, and distinguish publishable copy from
unresolved claims using only the brief and supplied assets? Repair any ambiguity.

Return the brief's location, the chosen page shape and any unresolved facts.
The deliverable is the story brief, handed to `cinematic-scroll` for design and
motion if that skill is installed and implementation is requested. Otherwise,
leave a complete brief that another builder can use. The brief does not authorise
publication, invented proof or a claim of improved conversion.
