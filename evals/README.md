# Evals

Turns "the skill has taste / triggers correctly" from a claim into a number.

```bash
npm run evals:run                                   # deterministic: golden fixtures + trigger-set shape
node evals/run.mjs --target build.html --spec mode-a-pinned-chapter   # score an agent-built file
```

## What runs deterministically (CI)

- **Golden fixtures** (`golden.json` → `goldenFixtures`) — committed reference outputs (the
  component library) are asserted every run: doctor score ≥ threshold + required content
  (`prefers-reduced-motion`, `var(--ease…)`) + banned-pattern absence (`filter: blur(`,
  `transition: all`). These double as regression anchors.
- **Trigger-set shape** — `trigger.json` is validated: every case has a `skill`
  matching an installed folder under `skills/`, a non-empty `query` and boolean
  `should_trigger`. The runner reports totals and counts for each skill.

The dataset now labels each case with its target `skill`; `should_trigger` applies
only to that skill, not the whole collection. All 23 original cinematic-scroll
queries and labels are preserved, including its historical audit overlap.
Sibling-skill negatives test routing boundaries, not whether the request is useful.
Ten additional mechanism cases cover entrance reveal, depth card, scroll-to-seek,
magnetic CTA, image sequence and horizontal collection with adjacent UI negatives.
Existing cursor, tilt and scrub-video cases remain; this extends coverage rather
than claiming those mechanisms were previously absent. Sixteen stack cases added on
2026-11-01 cover splat scans, baked simulation frames, Rive, Anime.js, Lenis,
physics and rendered flythroughs, with video-production, offline-simulation,
dashboard and app-animation negatives that belong to no skill here.

| Skill | Should fire | Near-miss negatives | Total |
|---|---:|---:|---:|
| cinematic-scroll | 27 | 22 | 49 |
| scroll-audit | 8 | 8 | 16 |
| launch-page-strategy | 8 | 8 | 16 |
| **Collection** | **43** | **38** | **81** |

The development set scored 1.00 precision and recall for every skill on main
`55bb03e` (`bench/skill-quality/route.py`), so it no longer separates good
descriptions from bad ones. `trigger-holdout.json` adds 30 harder cases that are
never used to tune descriptions; the runner validates their shape and rejects any
query copied from the development set. First result on `bd898b3`, judging each description
in isolation: cinematic-scroll precision 0.857 (one audit request fired), the
other two skills 1.00. Isolated scoring cannot separate the intended solo-install
audit fallback from a collection routing error.

`trigger-holdout-2.json` was committed before the next cinematic-scroll boundary
change, once the first holdout had been read twice for that boundary. It covers
ordinary scroll and gallery UI absent from both earlier sets. The runner rejects
a query repeated from the development set or an earlier holdout. A description
may name only examples that appear in the development set.

## What needs an LLM judge (not deterministic)

- **Triggering accuracy** — run the 95 cases in `trigger.json` against each named
  skill's frontmatter `description` with an LLM judge; assess each skill separately.
  Targets: recall ≥ 0.9 on positives, precision ≥ 0.9 on negatives. Tune the description
  until both clear.
- **Build specs** (`golden.json` → `buildSpecs`) — have an agent satisfy each prompt, then
  score the output: `node evals/run.mjs --target <built> --spec <id>`. Includes an
  anti-pattern trap that must trigger a guardrail redirect, not a literal blur animation.

## Self-critique

[Workflow scenarios](workflows.md) evaluate the normal edition's first build,
existing-app integration, brand precedence, restrained motion, planning-only
requests, truthful verification, and Studio boundary. These require an actual
agent run and artifact review; they are not passed by the static CI suite.

`npm run test:workflow` exercises the executable failure paths with Node's test
runner. `node --test tools/page-proof/runtime.test.mjs` adds real-browser regressions
for clean HTML, missing HTTP assets, overflow, and invisible no-JS title text.

The deterministic self-critique loop is the **verify orchestrator** (`npm run verify -- <file>`)
— an agent runs it on its OWN output before shipping (doctor + page-proof + contract gates).
Taste-level self-critique (does the build match the promised story?) is the LLM-judge layer
above. Together: machine-checkable craft + judged taste.
