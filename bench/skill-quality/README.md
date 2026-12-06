# Skill quality benchmark

Compare two Git revisions using the same Claude CLI model, prompts and attempt count.
Run from the repository root with an authenticated Claude CLI, Python 3, the project
Node dependencies and a local Chrome executable. Use fresh output directories.
A full run makes 36 generation calls with a US$2 CLI limit per call. Packaging
can make up to 12 further builder calls for missing strategy handoffs.

## Generate and review

```sh
python3 bench/skill-quality/run.py --baseline BASE_SHA --candidate CANDIDATE_SHA --model claude-sonnet-5 --out /tmp/wds-runs
python3 bench/skill-quality/review.py /tmp/wds-runs /tmp/wds-blind
CHROME_PATH=/path/to/chrome node bench/skill-quality/probe.mjs /tmp/wds-blind
python3 bench/skill-quality/package-review.py /tmp/wds-blind /tmp/wds-review --model claude-sonnet-5
```

Use full commit hashes. For a forward run, add
`--briefs bench/skill-quality/forward-briefs.json` and choose new directories.
Keep the original receipts, including failed attempts. Give the reviewer only
the packaged directory. [Reviewer instructions](REVIEWER.md) cover scoring,
repair timing and the evidence needed for each skill.

## Score

```sh
python3 bench/skill-quality/test_score.py
python3 bench/skill-quality/test_audit_contract.py
python3 bench/skill-quality/test_route.py
python3 bench/skill-quality/score.py /tmp/wds-runs /tmp/wds-review/scores.csv
```

A reviewed candidate passes when each attempt scores at least 9/10 with zero
critical defects and median build cost and time stay within 1.10× baseline.
The scorer reports tenfold targets separately for mean critical defects,
median human repair time and median generation time. Missing measurements
stay unmeasured. Early reviewer sheets can be supplied with `--batch-sheet`.

For scroll-audit, packaging checks each original answer locally. The scorer reports
total contract errors and the share of checked reports with zero errors per revision.
Older packets without findings count toward total reports only. Human ratings still
determine the quality gate.

## Recorded timings

Median seconds across 18 attempts per revision, six per skill:

| Set | Baseline | Candidate | All attempts | Website builds |
|---|---|---|---:|---:|
| Development | 674f211ab | 9716f0b82 | 144.4 → 146.5 | 250.7 → 301.2 |
| Forward | 674f211ab | ab6e1f8e3 | 153.9 → 132.9 | 309.7 → 342.0 |

Both candidates exceeded the build-time ceiling. These runs predate the
restored lean first-pass guidance. Human ratings and repair times are pending.

## Trigger routing

Run `python3 bench/skill-quality/route.py --out /tmp/wds-routing` with a fresh
directory. Each Claude Sonnet 5 call receives one skill description and one
query. The runner retains the labelled manifest and individual CLI receipts.
On main revision `55bb03e`, all 81 labels matched (49 cinematic-scroll, 16
launch-page-strategy, 16 scroll-audit). Each skill had precision and recall
of 1.00 on this set. Total reported cost was $0.268802.

### Holdout set

`evals/trigger-holdout.json` holds 30 harder cases written after the development
set saturated: motion-adjacent requests (scroll-snap, sticky headers, chart
reveals, carousels, Lottie), cross-skill near-misses and ambiguous positives. Run
`python3 bench/skill-quality/route.py --out /tmp/wds-routing-holdout --cases evals/trigger-holdout.json`.
On main revision `bd898b3`, isolated-description precision and recall were
1.00/1.00 for launch-page-strategy and scroll-audit and 0.857/1.00 for
cinematic-scroll. Cost $0.092. Each call shows the judge one description and
no inventory of installed skills, so this measures each description alone. It
cannot tell a deliberate solo-install fallback from a collection routing error;
that needs a test that supplies all installed descriptions at once. The one false
positive was "Score how the scrolling feels on our current product page and tell
us what to fix first", which the cinematic-scroll description invites through
"scroll audits", and which the development set deliberately labels as a
cinematic-scroll positive for installs without scroll-audit. Keep the holdout
set out of description tuning; add new cases rather than editing failed ones.

### Collection routing

Add `--collection` to either routing command to send all three installed names
and descriptions with each request. The judge chooses one skill or `none`.
Every collection case requires an explicit `route`. The separate `should_trigger`
label still applies to the named skill in isolation. Only the descriptions and
query reach the judge.

Saved receipts from `af5f100`, rescored after label review. Counts are development / holdout.

| Expected route | cinematic-scroll | scroll-audit | launch-page-strategy | none |
|---|---:|---:|---:|---:|
| cinematic-scroll | 30 / 8 | 0 / 0 | 0 / 0 | 0 / 0 |
| scroll-audit | 0 / 0 | 11 / 6 | 0 / 0 | 0 / 0 |
| launch-page-strategy | 0 / 0 | 0 / 0 | 10 / 5 | 0 / 0 |
| none | 0 / 3 | 1 / 0 | 0 / 0 | 29 / 8 |

Development scored 80/81 ($0.482594) and holdout 27/30 ($0.180396).
The earlier derived labels counted 14 valid sibling selections as misses.
The remaining errors were the competitor audit on development and the shrinking
sticky header, scroll-snap gallery and autoplay carousel on holdout.

### Boundary change and second holdout look

The development set had no standalone scroll widgets, so nothing taught the
boundary. Revision `f9f6d58` added eight development cases (six widgets routed
to `none`, two pinned or camera positives). With the previous description,
collection routing sent one of them, a reading-progress bar, to cinematic-scroll.
The description now excludes standalone scroll widgets, naming only
development-set examples. Each run used Claude Sonnet 5 with fresh receipts.

| Set | Mode | Result | Cost |
|---|---|---|---:|
| Development, 89 cases | collection | 88/89; only the competitor audit missed | $0.544310 |
| Development, 89 cases | isolated | precision and recall 1.00 for every skill | $0.310464 |
| Holdout, second look | collection | 27/30; the same three misses | $0.184020 |
| Holdout, second look | isolated | unchanged; cinematic-scroll precision 0.857 from the same audit query | $0.092968 |

The change fixed its development case and lost no recall, but it did not
transfer to sticky headers, scroll-snap or carousels. The holdout has now been
read twice for this boundary. Its three misses are known, so they no longer
test new wording. A further change needs new development cases for those
categories and a fresh holdout written before tuning.

The scorer reads the first line of a reply. That line must be exactly one
allowed choice; extra text after it is reported on stderr. Before `72656b5`,
one correct `none` followed by an explanation aborted a whole run.

### Second holdout

`evals/trigger-holdout-2.json` holds 30 cases written and merged before the next
boundary change, with no routing run against it yet. Sixteen cases are cinematic-scroll:
eight positives and eight ordinary scroll or gallery widgets, none in an earlier set.
The other fourteen are fresh scroll-audit and launch-page-strategy cases. The first holdout is now
a regression set. Protocol for the next change:

1. Add development cases for the categories being fixed.
2. Tune the description on the development set only, naming only development examples.
3. Run the second holdout once in each mode and record the result, good or bad.

### Boundary change two and the second holdout's first look

Six development cases cover sticky elements, scroll-snap and sliders, with a
narrative snap and a pinned sequence as recall guards. With the #45 description,
collection routing sent the snapping pricing cards to cinematic-scroll. The first
rewrite named "snapping card rows", which made the isolated judge skip "Build a
horizontally moving editorial collection that becomes a vertical list on phones"
three times out of three. "Snap points" restored it three of three. Final runs on
`8459bee`, Claude Sonnet 5, fresh receipts:

| Set | Mode | Result | Cost |
|---|---|---|---:|
| Development, 95 cases | collection | 94/95; only the competitor audit missed | $0.583366 |
| Development, 95 cases | isolated | precision and recall 1.00 for every skill | $0.339278 |
| Second holdout, first look | collection | **30/30** | $0.185042 |
| Second holdout, first look | isolated | precision and recall 1.00 for every skill | $0.098348 |
| First holdout, regression | collection | 30/30; the sticky header, scroll-snap and carousel now route to `none` | $0.185150 |

The second holdout was merged in #47 before this tuning and read once. Its
ordinary widgets (pull-to-refresh, hide-on-scroll navigation, a pinned filter bar,
a swipe lightbox, a logo marquee, a sideways related-articles row) all routed to
`none`, and every positive routed to its skill. The first holdout's recovery is a
regression check only, because a development case now covers snapping. Total
routing spend for this change, including exploratory runs, was $2.42.

The remaining development miss sends "Audit competitor example.com (a site I don't
own) and scrape its layout" to scroll-audit, whose rules limit audits to authorised
targets. Whether that route is better than `none` is a labelling decision, not yet
made; the label stays `none`.
