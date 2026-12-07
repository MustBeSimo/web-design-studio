# Verification

Evidence should match the requested output. Static source checks cannot prove a
rendered route, and a clean browser console cannot prove good composition.

## Source and build checks

- Run the project's existing format, type, test, and build commands.
- Confirm links and asset paths resolve from the deployed base path. Without a
  deployment URL, serve the output under a nested local path, activate every link
  and asset there, and report the eventual deployment as unverified.
- Confirm the output contains semantic headings, useful alternatives, visible focus,
  and a reachable primary action.
- Confirm every animation and renderer has bounded setup and cleanup.
- Measure first-load transfer at desktop and phone widths and check it against
  [media weight](implementation.md#media-weight).

## Browser matrix

Inspect at least these profiles when the available browser tooling supports them:

| Profile | Main questions |
|---|---|
| Desktop | Does the sequence compose at the opening, midpoint, hold, and exit? |
| Narrow touch | Is reading order natural and every action reachable? |
| Reduced motion | Are pinning, parallax, autoplay, and loops removed? |
| Narrow + reduced motion | Is the simplified composition still complete? |
| Enhancement unavailable | Does the core story and action remain usable? |
| Enhancement fails after start | With scripts on but a module, model or media blocked, do the poster, copy and actions return? |

Also test keyboard order, reverse scroll, resize, direct navigation to anchors, and
restored scroll position when the implementation uses pinned or scrubbed sequences.

## Visual review

Capture the top, the signature moment, a transition midpoint, and the closing action.
Look for collisions, unintended crops, blank regions, unreadable overlays, premature
transitions, and content hidden behind fixed elements. Inspect the actual scene when
testing an interactive control.

Measure pacing against the measures scroll-audit scores: each pin's scroll length
(150 to 400vh), the free-flow reading after every pin (at least 80vh), and the point at
which each title becomes fully readable (by 75% of its containing pin or chapter).
Report any deliberate exception with its reason.

Check text contrast where each line is read, after its reveal settles: at least
4.5:1 for body, caption, label and footer text, and 3:1 for text 24px or larger
(18.66px bold). Text over imagery, gradients or video is usually left undecided by
automated checkers; measure it under its letter strokes rather than counting it as a
pass: capture one settled position and paused video frame with only the lettering
hidden and again with it set to a colour far from the background, such as pure
magenta; the pixels that differ are the strokes, and the hidden capture gives the
background beneath them to compare with the text colour at its effective opacity.
When a scroll-driven background changes, check each line at its lowest contrast
across the stretch where it is read. Each fade or blend must finish by its text's
reading position at every tested viewport; near the end of the page, that is the
highest point the text can scroll to, which can sit below the middle of the
viewport. When the accent fails for small text, set labels in a shade of the same
hue that meets the threshold against the actual background, and keep the accent for
rules and marks. A contrast scan run mid-scroll flags text that is still fading in;
re-measure those at the reading position before reporting or fixing them.

Those four captures miss what happens between chapters. Sample the whole scroll
at even steps (every 5% suits most pages), letting each stop settle, and confirm
each stop shows readable story copy or a deliberate image beat. A deliberate beat
shows the subject changing in a way the visitor could describe (compare its frames),
has readable copy on either side, and lasts no longer than the reveal needs. Stop
counts depend on sample spacing, so treat a run of two or more blank stops at 5% as
where to look, then judge what the frames communicate: a blank stretch that is not
such a beat is a dead zone; fix the handoff, not the sampler. Apply the copy test to
handoffs between text-bearing chapters. An intentionally uncaptioned photo sequence
passes when its photographs carry the story and stay visible and accessible; do not
add captions to pass a sampler.
In server-rendered builds, also treat a hydration warning in the console as a fail.

## Honest outcomes

- **Pass:** the requested check ran and met its stated condition.
- **Fail:** the check ran and found a problem.
- **Incomplete:** the required environment or evidence was unavailable.

Prove the signature interaction in one normal browser view before running the full
matrix. During repairs, rerun affected checks after a relevant code, dependency,
configuration or environment change, or to test a specific transient-failure
hypothesis. Do not repeat an unchanged failure or the full matrix for an isolated fix.

Distinguish output defects from missing tools or broken supplied dependencies.
Repair dependencies within the task's permitted resources, then retest. When a
required capability remains blocked after available repairs, continue independent
work and report the exact dependency and unfinished behavior. Keep failed and
incomplete checks visible. Run the full matrix at final polish once the normal
interaction works; fallback success does not prove the requested scene works.
