# Blind comparison of five ways to build a scroll page

Simone chooses the spend before any generation. This plan authorizes no calls.
Measure how often Simone prefers Web Design Studio to each alternative and whether
one shorter instruction speeds up our builds while preserving quality.

## Calls and spending limits

| Option | Briefs | Attempts per brief per arm | Arms | Calls | At US$2 per call |
| --- | --- | ---: | ---: | ---: | ---: |
| Pilot | 1, 2, 3 | 3 | 5 | 45 | US$90 |
| Full | 1 through 6 | 3 | 5 | 90 | US$180 |

Each attempt gets one fresh CLI invocation, including any verification and
repairs within that invocation. Use `--max-budget-usd 2 --max-turns 60` and a
1,200-second timeout. Count failures and partials against the allocation. No retries,
paid judges, builder handoffs or paid assets. Run serially and check remaining funds
before each call. Stop on a missing cost receipt or an infrastructure failure.
If Simone expands the pilot before unblinding, keep the first 45 calls and add only
briefs 4–6 for up to US$90 more with separate approval and the same frozen protocol.
After a reveal, report further work as a separate experiment.

## Five arms

At run time fetch each GitHub repository at the exact commit below, verify its HEAD
and install only the listed paths into a fresh sandbox outside this repository.
Keep all competitor files out of version control here, including in result packets.
Record the tree hashes and the entry files actually read. Disable global and parent
skills, hooks, prior sessions, MCP servers and access to other arms.

| Arm | GitHub repository and commit | Installed content |
| --- | --- | --- |
| A · Plain prompt | None | Empty skill directory |
| B · Frontend Design | [anthropics/skills](https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/frontend-design) at `c82f95bc9d46711013adb11f692bcd915f559ce0` | `skills/frontend-design/` |
| C · GSAP Skills | [greensock/gsap-skills](https://github.com/greensock/gsap-skills/tree/aed9cfd3277740755f6bfc1155c7aa645403b760/skills) at `aed9cfd3277740755f6bfc1155c7aa645403b760` | Full `skills/` collection, all eight skills |
| D · Web Design Studio | MustBeSimo/web-design-studio at `40232d87f917965f6f7e993a8c3fd9a06ea6ab69` | `skills/cinematic-scroll/` |
| E · Lean candidate | Same as D | Same files with one temporary paragraph replacement |

In E only, replace the paragraph starting “Keep the first pass lean” and ending
“accumulating context.” in the sandbox's `SKILL.md` with exactly this text.

> Read one matching recipe. Build immediately. Open another reference only to resolve a specific implementation blocker.

Check the diff against D before generation. Abort if any other byte differs.
Keep the shipped skill untouched. This tests the wording, including its effect on
verification, and makes no prior assumption about a speed improvement.

## Common prompt and briefs

Use this prompt verbatim in every arm, followed by exactly one numbered brief below.
Append a machine-generated list of installed `SKILL.md` paths and frontmatter descriptions
to the same system prompt, sorted by path. A gets an empty list. Agents choose which
entries and references to read. Keep skipped-skill attempts in their assigned arms.

> Build the page described below in index.html, with local CSS and JS as needed.
> Use any relevant installed skills. Use the bold heading as the title without its
> final period. Keep the quoted action label verbatim.
> Link the action to the requested section and include the specified information there.
> Support keyboard, phone, reduced motion and script-free reading. Use the supplied
> local libraries or native browser features. Draw original visuals in code.
> Keep all files local. Avoid invented claims. Check the page before handing it off.

1. **Fold the light.** Launch a folding desk lamp for small studios. Show the hinge
   opening and the beam widening together as the reader scrolls. “See the mechanism”
   links to #hinge, which explains how the shade pivots around the joint.
2. **The last crossing.** Make an illustrated field journal of a night ferry.
   Trace the route from pier to channel to island as the three entries pass.
   “Read the log” links to #log with one observation for each stop.
3. **A room for sound.** Build an interactive acoustic room study. Orbit a real-time
   3D camera from the doorway to the listening seat on scroll. “Explore the room”
   links to #plan with the seat and speaker positions. Keep a static plan if WebGL fails.
4. **In the weft.** Teach beginners plain weaving. Use GSAP ScrollTrigger to pin
   a loom while a shuttle crosses and the threads alternate over and under.
   “Try the pattern” links to #pattern with both passes explained.
5. **Under the loupe.** Design a printmaker’s portfolio showing the same motif in
   relief and intaglio. Reveal the two impressions on scroll and let readers scrub
   a comparison. “Compare techniques” links to #process explaining where ink sits.
6. **Anatomy of a valve.** Explain a cutaway check valve to engineering students.
   Scroll through forward flow, closure and blocked reverse flow. “Trace the flow”
   links to #flow with a labelled diagram explaining the three states.

## Controls and evidence

- Freeze the plan commit, prompts, model (`claude-sonnet-5`), CLI and browser versions,
  host, tool permissions and kit checksums before spending. Give every arm the same
  Read, Write, Edit, Glob, Grep, Bash and local Chrome access. Block external fetches
  from builds. Keep the benchmark, evaluator tools and other attempts outside the sandbox.
- Supply identical local GSAP 3.13.0 with ScrollTrigger and Three.js r182 with its
  matching core module. Before any call, serve the kit locally and prove a working
  pin, a rendered mesh and the WebGL-off fallback in the evaluation browser.
  Stop if the kit fails. The [September 3D comparison](../skill-ab/run2-hard/RESULTS-RUN2.md)
  lost its intended test to missing dependencies.
- A block is one brief and attempt number across all five arms. Shuffle blocks and
  arm order within each block with a recorded private seed. Keep the pilot blocks first.
  Use a fresh workspace and identical initial context apart from the skill payload.
- Save timestamped tool requests and results, reference paths, output snapshots,
  first write, first observed render, verification and subsequent edits. Retain raw CLI
  receipts, model ID, tokens, turns, exit status, USD and wall seconds outside the repo
  in durable storage. Separate measured tool durations from model time and overlap.
  Measure wall time from CLI launch to exit, including skill reads and in-session checks.
  Exclude installation and independent evaluation. Report unknown durations explicitly.
  Hash and retain every original, including failures.

## Blind review and decision

1. A custodian assigns random IDs and independently shuffles presentation within each
   block. Seal the mapping, costs, logs and generation order away from Simone.
   Show only the brief, runnable originals at neutral URLs and uniform browser evidence.
   Withhold source and metadata until ratings are locked.
2. Capture desktop 1440×900 and touch 390×844, each with normal and reduced motion,
   plus no-JS and dependency failure. Check copy, keyboard action and destination,
   overflow, console errors, readable frames and reversible motion. Record evidence
   for defects. Use identical checks for all arms and exclude skill-specific grades.
3. Simone scores originals independently, then ranks each block with ties allowed.
   Record a reason and any suspected identity leak. Disclose the author as reviewer.
   Use the [build rubric](../skill-quality/REVIEWER.md) with 0 missing, 1 partial,
   2 complete for each of fidelity, interaction, visual craft, mobile usability and
   fallbacks. Judge motion by whether it explains the subject and reverses correctly.
4. Each attempt needs **at least 9/10 and zero critical defects**. Count invented
   claims, broken primary actions and inaccessible required content once per cause.
   Missing builds score zero and rank last. Capped or incomplete attempts fail the
   gate even if a partial page can be reviewed. Keep failures in every denominator.
5. Lock ratings before source inspection. Time human repairs on anonymized copies
   through successful recheck. Record zero for clean pages and unknown for unresolved
   repairs. Seal times and evidence before revealing the mapping.
6. Report D versus A, B and C separately, then E versus D. Show per-brief paired
   wins, ties and losses, pass counts, scores, defects, median cost and wall time.
   Include all attempts and raw denominators. Treat repeated attempts as clustered
   by brief. The pilot is exploratory. Report losses and inconclusive comparisons.
7. Recommend E only after the full run if every E attempt passes, median wall time
   falls, median cost stays within 1.10× D, and E has at least as many preference
   wins as losses against D.
   For each comparison divide the first arm’s medians by the second’s. Both cost and
   time must stay at or below 1.10× to pass the efficiency gate. Evaluate 10× reductions
   separately for mean critical defects, median human repair seconds and median build
   seconds. Require complete measurements and a positive baseline for each claim.
   Compare D and E reference reads, time to first write and repair loops. Report how
   often each arm read the relevant paragraph before writing the first file.
   Keep rollout a separate decision after review.
