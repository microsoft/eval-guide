# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [semver](https://semver.org/).

## [Unreleased]

### Added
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
