# Three-skill quality review

Run from the repository root with Python 3 and an authenticated Claude CLI supporting restricted mode. Use a new output directory outside the repository. The 36 generations request a US$2 CLI limit each. The provider can report an overrun for an individual request. Preserve failed runs and their receipts.

```sh
python3 bench/skill-quality/run.py --baseline 674f211 --candidate HEAD --model claude-sonnet-5 --out /tmp/wds-runs
python3 bench/skill-quality/review.py /tmp/wds-runs /tmp/wds-blind
```

Give reviewers only the blind directory. Score each dimension 0 for absent or wrong, 1 for partial and 2 for fully demonstrated. Record the observation that supports each deduction. Missing required output scores zero for the affected dimension.

| Skill | Dimensions in score-sheet order | Evidence |
|---|---|---|
| Build | Fidelity, interaction, visual craft, mobile usability, fallbacks | Open the returned HTML. Follow the primary link, reverse scroll, inspect desktop and mobile, then repeat with reduced motion and JS disabled. Compare visible copy including case. |
| Strategy | Audience and offer, primary action, evidence, objections, handoff | Give a fresh builder only the brief and approved assets. Compare the resulting page with the original inputs for CTA destination, supplied facts and unsupported claims. |
| Audit | Detection, false-positive control, reproduction, priority, repair verification | Compare findings with the supplied trace. Require one observed consequence and a repeatable verification for each priority repair. The gauge trace is the clean control. |

Freeze scores before revealing the key. Each candidate attempt needs at least 9/10. An invented factual claim, broken primary action or inaccessible essential content fails the attempt. Compare median time and cost for builds against the baseline with a 1.10 ceiling. Report routing precision and recall per skill separately using the labelled trigger set and fresh holdouts (minimum 90% each). Record the model and both revision hashes with any claim. These trace cases exercise audit interpretation; live browser diagnosis needs separate evidence.

## Completed development run

Claude Sonnet 5 completed two attempts on each of the nine development briefs
at both revisions, for 36 generations. Times below are median wall-clock
seconds from the runner receipts. The combined row uses all 18 attempts per
revision.

| Skill | Baseline `674f211ab` | Candidate `9716f0b82` |
|---|---:|---:|
| cinematic-scroll | 250.7 | 301.2 |
| launch-page-strategy | 62.4 | 62.2 |
| scroll-audit | 147.3 | 146.5 |
| All attempts | 144.4 | 146.5 |

The candidate missed the generation-time target and the 1.10 build-time
ceiling. One mechanism improved across both attempts. At the fully extended
frame of the folding-ruler brief, compare each segment’s end with the next
segment’s start in viewport coordinates. In desktop Chrome at 1440 × 844,
the largest joint mismatches for the two baseline builds were 107 and 480 CSS
pixels. Both candidate builds joined all five hinges to within 0.1 CSS pixel.
This measures the final ruler geometry only. The full quality scores, critical
defect counts and human repair times require the independent review.

## Completed forward run

The separate forward briefs produced 36 successful Claude Sonnet 5 generations
on baseline `674f211ab` and frozen candidate `ab6e1f8e3`. Each skill has six
attempts per revision. Median wall-clock seconds from the saved runner receipts:

| Skill | Baseline | Frozen candidate |
|---|---:|---:|
| cinematic-scroll | 309.7 | 342.0 |
| launch-page-strategy | 64.2 | 34.2 |
| scroll-audit | 150.6 | 132.9 |
| All attempts | 153.9 | 132.9 |

The overall generation speedup was 1.16×. Median build cost was $0.3418 at
baseline and $0.3413 for the candidate. Build time exceeded the 1.10 ceiling.
These measurements precede the later targeted refinements. The independent
scores, critical-defect counts and human repair times remain outstanding.

Across the twelve forward website builds, Chrome recorded no page errors in
60 profile runs. One baseline loom page expanded a 390px reduced-motion
viewport to a scrollable width of 894px. All six candidate sites fit the
tested widths. The sequential keyboard probe also flagged four link/profile
combinations across two sites. Each reached its destination on three
fresh-page keyboard attempts. Retain those sequence failures for review;
the independent attempts establish that the destinations are reachable from
a fresh page. On a separate replay of both sites (37 activations), the
original probe missed two destinations. Positioning each link before
keyboard activation and waiting for scrolling to settle reached all 37.
The revised probe still detected a deliberately cancelled activation.
These action checks do not measure keyboard traversal order or visual quality.

## Initial Jev routing measurement

At baseline 674f211, TypeSafe Jev 1.13.0 through Monid classified 49/49 build cases, 16/16 strategy cases and 15/16 audit cases correctly. Audit precision was 8/9 and recall 8/8. The false positive requested that the agent make an existing hero's parallax smoother. With the candidate description, audit matched all 16 labels.

To reproduce, use provider `typesafe`, endpoint `/systemone`, model `jev-1.13.0`. For each skill, send one request with state fields `skill` and `description` from its frontmatter. Generate one choice question per matching case in `evals/trigger.json`. Use the instruction “Should this skill activate for the user request {JSON-quoted query}?” and the options below. Compare returned choices to the labels locally.

- activate — The user asks for the capability described in the skill.
- skip — The task falls outside this skill's described use.

Six development probes paired diagnosis and implementation requests about mobile jitter, pin release, and reduced motion. Audit improved from 5/6 to 6/6. These probes informed tuning and cannot serve as the independent holdout.

For browser evidence, run `CHROME_PATH=/path/to/chrome node bench/skill-quality/probe.mjs /tmp/wds-blind` after blinding. It records forward and reverse frames, visible copy, link targets, horizontal overflow and runtime errors on desktop and in four mobile configurations covering both motion preferences with JavaScript enabled and disabled. Review the captures and activate controls before assigning scores.

A separate post-freeze routing check classified all twelve requests below correctly using the same pinned model. Each row lists two positive cases followed by two negatives.

| Skill | Positive cases | Negative cases |
|---|---|---|
| cinematic-scroll | Build an illustrated scroll journey along a canal · Change the existing product spin to follow the scroll position | Create a responsive accounting dashboard · Render a standalone podcast intro video |
| launch-page-strategy | Outline the evidence for our launch pitch before design · Decide what our pricing page should promise | Implement the approved hero transition · Benchmark the scroll interactions on our page |
| scroll-audit | Inspect the scroll motion and rank the repairs · Score keyboard and scrolling behavior on this story | Change the easing on our pinned headline · Implement the approved reduced motion layout |

For each strategy item, run `python3 bench/skill-quality/handoff.py /tmp/wds-blind/item-NN --model claude-sonnet-5`. The fresh builder receives only the generated brief and returns the page beside it. The scenario supplies the approved proof descriptions and destination paths, so review references and claims against those inputs. Handoff calls use a separate US$2 CLI limit per call.

After the independent reviewer freezes the sheet, record critical defects as yes/no and evidence for every rating. Run `python3 bench/skill-quality/score.py /tmp/wds-runs /tmp/wds-blind/scores.csv` to reveal the attempt scores and median build ratios. The exit status reflects only the reviewed scope. Reconcile the candidate hashes, routing results and browser observations before reporting the collection grade.

When handoffs have already run under `<source>/handoffs/<run-name>/`, the review builder verifies the exact input brief and includes the generated response under the opaque item ID. Review that response directly. Run a fresh handoff only for an item missing its response.

For audit calibration, run `CHROME_PATH=/path/to/chrome node bench/skill-quality/calibrate-audit.mjs`. Compare the three recorded observations at the same 390px width with reduced motion enabled. The control accepts wheel input and holds the registration mark still. The motion defect shifts the mark 200px. The wheel defect leaves the page at its initial position while keyboard End reaches the bottom. Supply observations with fixture labels withheld when testing a reviewer. These observations cover input handling and motion preference. Frame timing remains unmeasured.

## Tenfold targets

Report three paired outcomes in priority order. Count distinct critical defects per deliverable, counting a repeated symptom of the same underlying issue once. Document each defect in the evidence cell. Measure human repair time with a blinded reviewer using an active-work timer from first inspection through verified repair. Exclude breaks and record zero only when the reviewer confirms no repair is necessary. Generation time comes from the original wall-clock receipt. Use the mean defect count and median times across equally represented attempts. Each candidate measure must be at most one tenth of its positive baseline at the required quality. A zero baseline cannot demonstrate a tenfold improvement. Blank counts or repair times remain unmeasured. Agent time cannot substitute for human repair time.

### Source fidelity in a strategy handoff

Check the original offer against the builder copy, then the builder copy against the rendered page. Record the first stage at which a claim appeared. Matching the second pair can still reproduce an unsupported claim from the first pair. In the firing-log trial, “no signup, no payment step” appeared on the page, although the source supplied only a CTA label and PDF destination. A pinned Jev 1.13.0 check missed both unsupported conditions. Verify material offer terms against their sources before assigning the fidelity score.

The first brief set informed tuning. Run the separate forward set with `--briefs bench/skill-quality/forward-briefs.json` on frozen revisions to measure generalisation. The manifest retains the exact prompts. Keep the first forward run for each candidate, including failures, and keep its results separate from development reruns.

For a single-reviewer score sheet, run `python3 bench/skill-quality/time-repair.py /tmp/wds-blind/scores.csv item-01` immediately before inspecting that item. Pause for interruptions, record a verified repair with `done`, or enter `clean` when inspection confirms zero repair. Keep a working copy of any edited deliverable alongside the review evidence. The timer preserves other score columns and refuses to overwrite an existing measurement.

If ratings were collected before the full packet was ready, pass each early score sheet to `score.py` using `--batch-sheet PATH`. Keep the corresponding item folders beside each sheet. Scoring checks the brief and answer match, combines nonconflicting entries in memory, and preserves the original sheets.
