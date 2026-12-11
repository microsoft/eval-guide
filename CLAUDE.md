# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

This is a **content/plugin repository**, not an application. It ships an AI-agent evaluation toolkit for Copilot Studio in two parallel forms:

- **Claude Code plugin** — skills under `skills/*/SKILL.md`, registered via `.claude-plugin/plugin.json` and `marketplace.json`.
- **GitHub Copilot prompts** — equivalent prompts under `.github/prompts/*.prompt.md`, with always-on instructions in `.github/copilot-instructions.md`.

There is no build step for Claude Code or GitHub Copilot. Changes are validated by running the skills end-to-end against an agent description, plus a few checks that CI runs on every PR: `node scripts/check-sync.js` (skills ↔ prompts headings, versions, docs, Markdown links), the eval runner's unit tests (`npm test` in `skills/eval-guide/scripts/`), `node evals/run-evals.js --dry-run`, `python scripts/check-dashboards.py`, and `python scripts/build-cowork.py --check`. The dogfood behavior evals in `evals/` run with `node evals/run-evals.js` (see `evals/README.md`).

`AGENTS.md` is the master cross-tool instruction file. `README.md` is the canonical user-facing docs. When changing user-visible behavior, keep all three (`README.md`, `AGENTS.md`, `.github/copilot-instructions.md`) in sync — they each describe the same routing table for a different audience.

## High-level architecture

### The 6 skills form a pipeline, not a flat catalog

`/eval-guide` is the orchestrator that walks the customer through the operational workflow (Discover → Plan → Generate → Run → Interpret) over Microsoft's ***Practical Guidance on Agent Evaluation* — 10-step playbook**. The canonical methodology spine is `skills/eval-guide/playbook.md`; every skill points to it rather than restating the methodology. The other 5 skills are extracted stages that can be invoked directly:

| Skill | Role |
|---|---|
| `eval-guide` | Orchestrator. Owns the dashboard workflow and stage transitions. |
| `eval-suite-planner` | Stage 1 standalone. Produces eval-suite workbook plus an interactive HTML review page. |
| `eval-generator` | Stage 2 standalone. Produces test-case CSVs / conversation blueprints. |
| `eval-result-interpreter` | Stage 4 standalone. SHIP/ITERATE/BLOCK verdict from results. |
| `eval-triage-and-improvement` | Stage 4 deep-dive. Interactive remediation. |
| `eval-faq` | Methodology Q&A grounded in Microsoft's eval ecosystem. |

When editing one stage's behavior, check whether the corresponding standalone skill needs the same change. The orchestrator and standalones share methodology but have separate SKILL.md files.

### The dashboard is the review checkpoint

`/eval-guide` uses interactive review surfaces instead of asking "does this look right?" in chat. Stage 1 Plan produces a populated workbook plus `eval-suite-<agent>-<date>-review.html`. Generate and Interpret use the dashboard server flow:

1. Skill writes stage data to `stage-N-data.json`.
2. Skill launches `python skills/eval-guide/dashboard/serve.py --stage <name> --serve --data stage-N-data.json`; the command blocks.
3. `serve.py` injects the JSON into a template (`dashboard/templates/<stage>.html` composed into `base.html`) and serves it on `http://localhost:3118`.
4. The user edits inline (edits auto-save to the local server). On **Approve & Continue** or **Incorporate Changes & Regenerate**, the browser POSTs to `/api/feedback`.
5. `serve.py` prints the feedback JSON to stdout between `===EVAL_GUIDE_FEEDBACK_BEGIN===` / `===EVAL_GUIDE_FEEDBACK_END===` and exits. No file is downloaded or moved.
6. Skill parses the feedback from stdout. **No `.docx` or `.csv` is generated until the user confirms via the dashboard.**

Hosts without a local server (Copilot Cowork) use `serve.py --handoff` instead: it writes the page and exits, and the buttons show the same marker block for the user to paste into the chat. If you change the feedback payload or the buttons in `base.html`, keep both modes working and rebuild `orient-dashboard.html`.

Stage names map to file names for served dashboards: `generate` (2), `interpret` (4). Stage 3 (Run) executes tests directly with no dashboard. The planner HTML review page follows `skills/eval-guide/plan-review-page.md`; served dashboard templates live in `dashboard/templates/`, with example stage data in `dashboard/examples/`.

### Microsoft Copilot Cowork build

The same skills also ship to Microsoft Copilot Cowork. `scripts/build-cowork.py` writes `dist/cowork/` (gitignored): a Microsoft 365 app package (`manifest.json` v1.28 with `agentSkills`, generated icons, `skills/`) and one zip per skill. It never edits `skills/`; instead it strips the update-check `preamble`, inserts `cowork/host-notes.md` after each skill's title, rewrites install-path lookups and `--serve` launches (to `--handoff`), copies the eval-guide docs a standalone skill cites into its `references/`, and leaves out the runner, examples and maintainer scripts (`EXCLUDE`). It fails on Cowork limits, notably **at most 20 companion files per skill**: when you add a file under `skills/eval-guide/`, check `python scripts/build-cowork.py --check`, and add the file to `EXCLUDE` if Cowork can't use it. Behavior that differs in Cowork belongs in `cowork/host-notes.md`, not in the skills. The release workflow attaches the zips to each GitHub Release.

### Eval execution path (Stage 3)

`skills/eval-guide/scripts/eval-runner.js` is a Node script that talks to a live Copilot Studio agent over DirectLine, runs CSV test cases, and uses the Anthropic SDK as an LLM judge for `Compare meaning` / `General quality` methods. It requires `ANTHROPIC_API_KEY` and either `--token-endpoint` or `--directline-secret`, and its SDK dependency is declared in `skills/eval-guide/scripts/package.json` (`npm install` there once).

```bash
node skills/eval-guide/scripts/eval-runner.js --token-endpoint <url> --csv-dir <dir>
```

Because import CSVs carry no testing method, the runner resolves methods from a `Testing method` column, then from `*-with-methods.csv` files next to the test CSVs (or `--methods <file>`), then `--default-method`. `--model` / `EVAL_JUDGE_MODEL` set the judge model (default `claude-sonnet-5-5`). Unit tests live in `skills/eval-guide/scripts/test/`.

This is the only stage that requires a running agent.

### Versioning and self-upgrade

Every `/eval-guide` invocation runs `bin/eval-guide-update-check` from the SKILL.md `preamble:` block. The script compares `VERSION` against `microsoft/eval-guide@main` on GitHub and prints `UPGRADE_AVAILABLE <old> <new>` / `JUST_UPGRADED <old> <new>` / nothing. The skill body has explicit handling instructions for each output. State (config, snooze, just-upgraded marker) lives in `~/.eval-guide/`.

When bumping a release: edit `VERSION`, update `.claude-plugin/plugin.json`, `marketplace.json`, and `skills/eval-guide/scripts/package.json` versions (`check-sync.js` enforces they match), add a `CHANGELOG.md` entry, and merge to `main` so the remote check picks up the new version.

## Conventions to preserve

These are non-obvious invariants enforced across all 6 skills — keep them consistent when editing:

- **CSV format for Copilot Studio import**: exactly 2 columns — `Question`, `Expected response` (one row per case). The testing method is assigned per row in Copilot Studio's Evaluate tab **after** import — it is NOT a CSV column. All other methodology metadata (set type, trust&safety category, gate, target, regression class, provenance) travels in the workbook/manifest, never the CSV. Group test cases by eval set into separate CSV files. (A 3-column `-with-methods` variant may be emitted for human readability only — it is never the import format.)
- **Valid testing methods**: `General quality`, `Compare meaning`, `Text similarity`, `Exact match`, `Keyword match`, `Capability use`, `Custom`. The first five are the Copilot Studio core set; the last two extend it.
- **Stages 0–2 must work without a running agent.** Description-based mode is the default; live-agent mode is an enhancement when the Copilot Studio plugin is also installed. Don't introduce code paths that require live agent connectivity in those stages.
- **Architecture-aware scoping**: planner output should change based on whether the agent is prompt-level / RAG / agentic. Don't generate tool-routing tests for a simple FAQ bot.
- **Every eval plan must include at least one adversarial / safety scenario.**
- **No blended score.** Each eval set is judged against its own bar; reports never collapse sets into one overall pass rate as the verdict.
- **Holdout lives in the manifest.** About 30% of each set's cases carry `split: holdout` (manifest only, never the CSV). The improvement loop (`skills/eval-guide/improvement-loop.md`) keeps a change only when the target set improves beyond noise, the holdout does not drop, and nothing else regresses.
- **Privacy for production-derived cases.** Cases built from real conversations are written in new words; never copy user text, names, e-mails, or figures.
- **Explain reasoning, don't just produce artifacts.** The skills are pitched as enablement accelerators — the user should learn the methodology, not just receive output. Calibrate verbosity accordingly.
- **The Per-Agent Eval Maturity Model** (5 pillars × 5 levels, L100→L500) is the outcome scorecard (`maturity-model.md`), mapped onto the playbook: P1=Step 1, P2=Steps 2–5, P3=Steps 6+8, P4=Steps 7+9, P5=Step 8; Step 10 is the org-wide bridge. A `/eval-guide` session moves Pillars 1, 2, and 4 from L100 to L300, and Pillars 3 and 5 to L200 (via the rerun-protocol and baseline-comparison starter artifacts). Keep that scoping consistent.
