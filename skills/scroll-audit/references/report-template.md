# Remediation plan template

Write the template below to the requested destination (default remediation-plan.md). It retains the report fields and
check thresholds from this repository's audit-mode.md, with the current product
name and sentence case headings. These are audit fields, not design defaults.

Replace placeholders only with supported findings. Use "not assessed" where a
number or pass/fail result is unavailable. In the executive summary, name the
route, browser, device or emulation, motion preference, scope and missing checks.
Explain the observation and deduction ledger behind each score, writing each
result as arithmetic another reviewer can recompute. Keep all seventeen taste
checks from [scoring](scoring.md). Each status is exactly one of PASS (the check
ran and found no violation), FAIL, not applicable (the page has nothing the rule
covers) or not assessed (evidence unavailable). Not applicable means the page lacks
the mechanism a rule examines, such as no parallax for a parallax rule; a rule that
names a behaviour any scrolling page could show, such as auto-playing scroll motion,
is PASS when you looked and found none. For a combined rule, use FAIL if
any part fails, otherwise not assessed if any part is unavailable. Never qualify
a PASS as inferred or tentative. Label effort estimates and projected scores as
estimates. A projected score is not a measured repair result. If any dimension is
provisional or not assessed, replace the overall score and grade placeholders
with "not assessed" and give the reason; otherwise grade the unrounded mean. In a
provisional dimension's row, keep the score and grade measured so far, write
Provisional in Status and leave Weighted blank.

```markdown
# Web Design Studio scroll audit report

## [Site URL] -- [Date]

### Executive summary
[Brief description of the site and overall impression]

### Overall score: [X]/100

**Grade: [A/B/C/D/F]**

### Dimension scores
| Dimension   | Score | Grade | Status   | Weight | Weighted |
|-------------|-------|-------|----------|--------|----------|
| Pacing      | XX    | A/B/C/D/F | Pass/Warning/Critical/Provisional | 25% | XX |
| Performance | XX    | A/B/C/D/F | Pass/Warning/Critical/Provisional | 25% | XX |
| Accessibility| XX   | A/B/C/D/F | Pass/Warning/Critical/Provisional | 25% | XX |
| Emotional Arc| XX   | A/B/C/D/F | Pass/Warning/Critical/Provisional | 25% | XX |

### Detection summary
- Scroll library: [GSAP/Lenis/Locomotive/Custom/none]
- Pin count: [N] (total duration: [X]vh)
- Parallax layers: [N] (max per chapter: [N])
- 3D transforms: [N] elements
- Compositor layers (desktop): [N]
- Compositor layers (mobile): [N]
- Scroll jank (10s test): [X]%
- Event listeners: [N] scroll listeners, [N] passive

### Deduction ledger
| Dimension | Evidence and count | Formula deduction | Taste deduction / cap | Result |
|---|---|---|---|---|
| Pacing | [evidence] | [−N (cap N)] | [−N or none] | [100 − N − N = XX] |
| Performance | [evidence] | [−N (cap N)] | [−N or none] | [100 − N − N = XX] |
| Accessibility | [evidence] | [−N (cap N)] | [−N, critical cap or none] | [100 − N − N = XX; wrap in min(…, 29) only when the cap's condition holds] |
| Emotional Arc | [evidence] | [−N (cap N)] | [−N or none] | [100 − N − N = XX] |

### Taste guardrail check
| Rule | Status | Notes |
|------|--------|-------|
| Blur animation | [status] | |
| Scroll-jacking on narrow screens | [status] | |
| Consecutive pins without breathing room | [status] | |
| Parallax on small text | [status] | |
| setState in scroll handler | [status] | |
| Layout-property animation | [status] | |
| Excess depth layers | [status] | |
| Raw scroll listener without rAF | [status] | |
| 3D on touch / reduced motion | [status] | |
| Auto-playing scroll motion | [status] | |
| Same easing for all chapter animations | [status] | |
| Default easing | [status] | |
| All text centre-aligned | [status] | |
| Repeated depth multipliers | [status] | |
| Repeated adjacent transitions | [status] | |
| Repeated adjacent titles | [status] | |
| Same palette temperature across chapters | [status] | |

### Critical issues (fix first)
1. **[Issue Title]** -- Impact: [Dimension -X points, or unscored with the observed evidence] -- Fix: [Specific, actionable fix with estimated effort]
   - Evidence: [Detection evidence]
   - Reproduce: [Starting state, input and observable failure]
   - Verify the repair: [Same conditions and observable passing behavior]
   - Code hint: [File or pattern to change]

### Warnings (fix soon)
1. **[Issue Title]** -- Impact: [Dimension -X points, or unscored with the observed evidence] -- Fix: [Specific fix]
   - Evidence: [Detection evidence]

### Recommendations (nice to have)
1. **[Suggestion]** -- Expected improvement: [Dimension +X points]
   - Rationale: [Why this helps]

### Estimated fix effort
- Critical: X hours
- Warnings: X hours
- Recommendations: X hours
- **Total: X hours**

### Before/after score projection
| Dimension   | Current | After Critical Fixes | After All Fixes |
|-------------|---------|---------------------|-----------------|
| Pacing      | XX      | XX (+X)             | XX (+X)         |
| Performance | XX      | XX (+X)             | XX (+X)         |
| Accessibility| XX     | XX (+X)             | XX (+X)         |
| Emotional Arc| XX     | XX (+X)             | XX (+X)         |
| **Overall** | **XX**  | **XX (+X)**         | **XX (+X)**     |
```
