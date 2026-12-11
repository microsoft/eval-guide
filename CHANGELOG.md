# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [semver](https://semver.org/).

## [Unreleased]

### Added
- Microsoft Copilot Cowork support. `scripts/build-cowork.py` packages the six skills as a Microsoft 365
  app package (`eval-guide-cowork-<version>.zip`, manifest v1.28 with `agentSkills`) and as one upload zip
  per skill, and fails when a package breaks a Cowork limit (names, description length, 20 companion files
  per skill, upload size). Each Cowork skill gets `cowork/host-notes.md`: files live in OneDrive, Word and
  Excel come from Cowork's skills, Stage 3 runs in Copilot Studio's Evaluate tab, and there is no update
  check. Standalone skills carry the eval-guide docs they cite in `references/`. Install and publishing
  steps are in `cowork/README.md`; CI runs the check and each release attaches the zips.
- `serve.py --handoff`: writes a review dashboard as a standalone HTML file and exits, for hosts that can't
  run a local server. Approve and Regenerate then show the feedback block for the user to paste into the
  chat.
- `skills/eval-guide/improvement-loop.md`: the operating protocol for playbook Steps 7–9 as two loops on one
  eval set. In development, change one thing at a time and keep it only when the target set improves beyond
  noise, the holdout does not drop, and nothing else regresses. In production, turn conversation signals
  into failure themes and new cases written in new words. Includes a readiness check before climbing, a
  change ledger, a weekly cadence, and guardrails.
- Generate: an `instruction_following` capability dimension (one set per rule family in the agent's own
  instructions), a 5–10 case size per set, and a `split: dev | holdout` field on every case (about 30%
  holdout, manifest only).
- Interpret and triage: pass^k next to pass rates, no blended score, holdout check on before/after,
  one-change-at-a-time fixes, conversation signals and the privacy rule for production-derived cases.
- The eval loop (`improvement-loop.md` §5): an eval health scorecard (escape rate, coverage, grader agreement,
  stability, discrimination, headroom, freshness), one eval change at a time on the weakest measure, a keep
  rule for eval changes (the case must fail on the known-bad behavior and pass on a known-good answer), and
  rules for raising the bar as the agent improves.
- Rerun protocol: an incident trigger, holdout in every rerun. Baseline comparison: per-set rows instead of
  an overall rate, holdout and pass^k rows, and decision rules for holdout drops and small sets.
- README: one-line pitch, badges (stars, release, CI, license, Discussions), a "Why eval-guide" section, a
  five-minute quick start on `workshop/sample-agent.yaml`, and a Community and support table.
- `SUPPORT.md`, `CODE_OF_CONDUCT.md`, and `ROADMAP.md`.
- Issue forms for bug reports and feature or eval-scenario requests, with blank issues routed to
  Discussions, and a pull request template with the repo's sync and test checklist.
- `.github/workflows/release.yml`: when `VERSION` changes on `main`, tags `vX.Y.Z` and publishes a GitHub
  Release with the matching changelog section. `.github/release.yml` groups generated release notes by label.

### Changed
- CONTRIBUTING.md: ways to contribute without code, how issues are triaged, how to try a change locally
  with `bin/eval-guide-sync-dev`, and the release steps now use the Unreleased section and the Release
  workflow.

## [1.1.0] - 2026-12-11

### Fixed
- **Eval runner scored every case as General quality.** Since the import CSVs moved to two columns
  (Question, Expected response), `eval-runner.js` no longer found a testing method and fell back for every
  case. It now reads methods from a `Testing method` column, from `*-with-methods.csv` files next to the
  test CSVs, or from `--methods <file>`, and warns about every case that falls back to `--default-method`.
- `--csv-dir` no longer runs the `-with-methods.csv` reference files as duplicate test sets, and no longer
  picks up earlier `eval-results-*.csv` output on a re-run.
- `Text similarity` now uses the similarity judge instead of the generic fallback rubric.
- The CSV parser handles line breaks inside quoted fields and a UTF-8 byte-order mark.
- The LLM judge reads the response's text blocks, so a leading thinking block no longer yields an empty
  score. Cases the judge can't score are reported as N/A instead of Fail.

### Changed
- The judge model is now configurable with `--model` or `EVAL_JUDGE_MODEL`, and defaults to
  `claude-sonnet-5-5` (was pinned to `claude-sonnet-4-20250514`). On models that support it, a refused
  judgment is retried on a fallback model by the API.
- README: dashboard section matches the current workflow (orient snapshot, workbook review page for Plan,
  localhost dashboards for Generate and Interpret); repository tree lists `evals/`, `workshop/`,
  `scripts/`, the orient dashboard, and `eval-driven-development.html`.
- CLAUDE.md describes the `serve.py --serve` feedback flow the skill actually uses.
- AGENTS.md lists the valid testing methods.

### Added
- `skills/eval-guide/scripts/package.json` declaring the runner's `@anthropic-ai/sdk` dependency, plus
  unit tests for the runner.
- `evals/run-evals.js`: captures `/eval-guide` transcripts with Claude Code and grades them with an LLM
  judge against each case's pass and fail conditions and the suite's ship thresholds.
- `scripts/check-sync.js`: fails CI when a skill and its Copilot prompt drift apart, versions disagree,
  docs miss a skill or testing method, or a Markdown link is broken.
- `scripts/check-dashboards.py`: renders every example dashboard.
- GitHub Actions: `ci.yml` on every PR, and a manual `self-evals.yml` for the dogfood evals.
- `CONTRIBUTING.md` and this changelog.

## [1.0.0]

First release: six skills (`/eval-guide`, `/eval-suite-planner`, `/eval-generator`,
`/eval-result-interpreter`, `/eval-triage-and-improvement`, `/eval-faq`) with matching GitHub Copilot
prompts, interactive review dashboards, the DirectLine eval runner, and the dogfood eval suite.
