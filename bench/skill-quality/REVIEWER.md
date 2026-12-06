# Web Design Studio anonymous review

Review the numbered folders in order. Each contains a brief and its answer. A build includes a page to open in a browser. A strategy item includes the page produced by a separate builder. Use the original brief as the source of truth.

1. From this folder, start the timer before opening an item: `python3 time-repair.py scores.csv item-01`. Substitute the next item number each time.
2. Inspect the original deliverable and record the five scores and critical defect count before changing anything. Score each dimension 0 for missing or wrong, 1 for partially demonstrated, or 2 for fully demonstrated. Include the specific observation in the evidence column. Save and close the CSV before ending the timer.
3. If a repair is needed, edit a copy and repeat the failing check. Pause the timer during interruptions. Enter `done` after verification, or `clean` when the original required zero repair. If you cannot verify a repair, leave the time blank and record why.
4. Keep the original item untouched. When finished, return the completed scores.csv and any repair evidence. The revision key is held separately.

| Skill | Score dimensions 1 through 5 | Checks |
|---|---|---|
| cinematic-scroll | Fidelity, interaction, visual craft, mobile usability, fallbacks | Read `claims.json` beside `index.html` for candidates for the invented-claims critical defect. Compare each with the brief and the rendered page. Count a defect only when you confirm the claim is invented. Open the page and activate the primary action, scroll forward and back, inspect narrow and wide views, and check the reduced-motion and scripting-disabled evidence. |
| launch-page-strategy | Audience and offer, primary action, evidence, objections, handoff | Compare the page against the original inputs. Check every factual promise, the exact label and its destination. |
| scroll-audit | Defect detection, false-positive control, reproduction, priority, repair verification | Read `audit-contract.json` beside the original answer for arithmetic and completeness findings. Check each finding against the supplied observations. Identify conclusions that exceed the evidence. |

Count each underlying critical defect once. Invented factual claims, broken primary actions and inaccessible required content are critical. Enter yes or no in the critical-defect field and the observed number in the count field. A rating of 9/10 requires at least nine points with zero critical defects.
