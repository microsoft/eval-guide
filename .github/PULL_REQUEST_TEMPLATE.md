## What this changes

<!-- One or two sentences. Link the issue it closes, e.g. "Closes #12". -->

## Why

<!-- The user problem this solves. -->

## Checklist

- [ ] Skills and Copilot prompts changed together (`skills/*/SKILL.md` ↔ `.github/prompts/*.prompt.md`)
- [ ] If user-visible: `README.md`, `AGENTS.md`, and `.github/copilot-instructions.md` updated
- [ ] If a stage changed: both `/eval-guide` and the matching standalone skill updated
- [ ] Checks pass locally (`node scripts/check-sync.js`, runner `npm test`, `node evals/run-evals.js --dry-run`, `python scripts/check-dashboards.py`)
- [ ] For behavior changes: affected dogfood evals in `evals/` run, and `evals/eval-plan.md` / `test-cases.json` updated if behavior changed on purpose
- [ ] `CHANGELOG.md` has an entry under **Unreleased**

## How I tested it

<!-- Prompts you ran, the agent description you used (e.g. workshop/sample-agent.yaml), and what you checked. -->
