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
python3 bench/skill-quality/test_route.py
python3 bench/skill-quality/score.py /tmp/wds-runs /tmp/wds-review/scores.csv
```

A reviewed candidate passes when each attempt scores at least 9/10 with zero
critical defects and median build cost and time stay within 1.10× baseline.
The scorer reports tenfold targets separately for mean critical defects,
median human repair time and median generation time. Missing measurements
stay unmeasured. Early reviewer sheets can be supplied with `--batch-sheet`.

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
Within the selected file, a positive row supplies the expected skill for all
rows with that exact query. Without a matching positive, a negative expects
`none`. Conflicting positive skills are rejected. Each input row gets one
call and one receipt. Rows in the 3×4 table are expected skills, columns are
predicted outcomes. A separate expected-none line accounts for every negative
with no matching positive, including those that plausibly fit a different skill.
