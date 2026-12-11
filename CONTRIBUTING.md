# Contributing

This project welcomes contributions and suggestions. Most contributions require you to agree to a
Contributor License Agreement (CLA) declaring that you have the right to, and actually do, grant us
the rights to use your contribution. For details, visit https://cla.opensource.microsoft.com.

When you submit a pull request, a CLA bot will automatically determine whether you need to provide
a CLA and decorate the PR appropriately (e.g., status check, comment). Simply follow the instructions
provided by the bot. You will only need to do this once across all repos using our CLA.

This project has adopted the [Microsoft Open Source Code of Conduct](https://opensource.microsoft.com/codeofconduct/).
For more information see the [Code of Conduct FAQ](https://opensource.microsoft.com/codeofconduct/faq/) or
contact [opencode@microsoft.com](mailto:opencode@microsoft.com) with any additional questions or comments.

## Ways to contribute

You don't need to write code to help:

- **Answer a question** in [GitHub Discussions](https://github.com/microsoft/eval-guide/discussions).
- **Report a bug or a confusing step** with the [bug report form](https://github.com/microsoft/eval-guide/issues/new?template=bug_report.yml).
- **Propose an eval scenario** your agents need (a domain, a risk, a test pattern) with the
  [feature request form](https://github.com/microsoft/eval-guide/issues/new?template=feature_request.yml).
- **Improve the docs**: README, `USAGE.md`, the reference docs under `skills/eval-guide/`, or the FAQ.
- **Pick up an issue** labelled [`good first issue`](https://github.com/microsoft/eval-guide/labels/good%20first%20issue)
  or [`help wanted`](https://github.com/microsoft/eval-guide/labels/help%20wanted). Comment on it first so
  nobody duplicates work.
- **Share what you built** in Discussions → Show and tell. Real examples help other teams more than anything.

For anything bigger than a small fix, open an issue or an Ideas discussion first so we can agree on the
approach before you spend time on it. [ROADMAP.md](ROADMAP.md) lists where the project is heading.

## How issues are triaged

New issues get `needs-triage`. A maintainer then labels them `bug`, `enhancement`, or `documentation`,
and adds `good first issue` or `help wanted` when an outside contributor could take it. Pull requests that
fill in the [PR template](.github/PULL_REQUEST_TEMPLATE.md) and pass CI get reviewed fastest.

## Trying your change in Claude Code

`bin/eval-guide-sync-dev` copies `skills/eval-guide/` from your checkout into `~/.claude/skills/eval-guide/`, so you can run
`/eval-guide` with your changes before opening a pull request. A quick end-to-end check is to run it on
[`workshop/sample-agent.yaml`](workshop/sample-agent.yaml).

## How this repo is laid out

The toolkit ships twice: as Claude Code skills (`skills/*/SKILL.md`) and as GitHub Copilot prompts
(`.github/prompts/*.prompt.md`). [`CLAUDE.md`](CLAUDE.md) explains the architecture and the conventions
every skill must keep (2-column import CSVs, valid testing methods, architecture-aware scoping, and so on).
The canonical methodology is [`skills/eval-guide/playbook.md`](skills/eval-guide/playbook.md); point to it
rather than restating it.

## Making a change

1. **Change both surfaces.** When you edit a skill, make the same change in its prompt file, and the other
   way round. If the change is user-visible, also update `README.md`, `AGENTS.md`, and
   `.github/copilot-instructions.md`.
2. **Check the orchestrator and the standalone skill.** `/eval-guide` and the five standalone skills share
   methodology but have separate files. A change to one stage usually belongs in both.
3. **Run the checks** (CI runs them too):

   ```bash
   node scripts/check-sync.js
   npm ci --prefix skills/eval-guide/scripts && npm test --prefix skills/eval-guide/scripts
   node evals/run-evals.js --dry-run
   python scripts/check-dashboards.py
   ```

   `check-sync.js` fails when a skill's section headings no longer match its prompt. If a difference is
   intentional, add it to `HEADING_EXCEPTIONS` in that script and say why in the PR.
4. **Run the dogfood evals for behavior changes.** For changes to `skills/eval-guide/SKILL.md`, the dashboard
   templates, `serve.py`, or the reference docs, run the affected cases in [`evals/`](evals/README.md). When
   behavior changes on purpose, update `evals/eval-plan.md` and `evals/test-cases.json` in the same PR.
5. **Dashboard templates.** If you change `templates/orient.html`, `templates/base.html`, or
   `examples/stage-orient-data.json`, run `python skills/eval-guide/dashboard/build-orient.py` and commit
   the regenerated `orient-dashboard.html`.

## Releasing

1. Update `VERSION`, the versions in `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`, and
   `skills/eval-guide/scripts/package.json` (`check-sync.js` checks they match).
2. Move the **Unreleased** entries in [`CHANGELOG.md`](CHANGELOG.md) under a new `## [X.Y.Z] - YYYY-MM-DD`
   heading. Contributors add their entries under **Unreleased** in each pull request.
3. Merge to `main`. The **Release** workflow (`.github/workflows/release.yml`) then tags `vX.Y.Z` and
   publishes a GitHub Release with that changelog section, so everyone watching releases is notified.
   Installed copies pick up the new version through `bin/eval-guide-update-check`.
