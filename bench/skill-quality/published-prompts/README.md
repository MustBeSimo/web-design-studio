# Published prompt routing

At revision `78ecaf8`, Claude Sonnet 5 selected the skill named in **15 of 16** published triggers. Thirteen were blockquotes in `examples/PROMPTS.md` and three followed “Then ask” in the root README. Each blockquote was one request, with Markdown quote markers removed, wrapped lines joined, and placeholders preserved. The labels in [cases.json](cases.json) record the skill explicitly requested before the run.

| Expected | cinematic-scroll | scroll-audit | launch-page-strategy | none |
|---|---:|---:|---:|---:|
| cinematic-scroll | 11 | 1 | 0 | 0 |
| scroll-audit | 0 | 2 | 0 | 0 |
| launch-page-strategy | 0 | 0 | 2 | 0 |

[Case 10](receipts/case-010.json) requested cinematic-scroll by name, but asked for an audit and a prioritized repair list with no build changes. The judge chose scroll-audit. The published prompt now names scroll-audit to preserve that review-only intent. The table describes the original wording.

The single collection run cost **USD 0.104200**. The [manifest](receipts/manifest.json) records the descriptions, labels, model and judge instructions. Numbered receipts retain the CLI decision, success status, model usage and cost.

```sh
python3 bench/skill-quality/route.py --collection --cases bench/skill-quality/published-prompts/cases.json --out /tmp/wds-published-prompts-new
```
