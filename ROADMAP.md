# Roadmap

This is where eval-guide is heading. It is a direction, not a promise of dates. Comment on any item, or
propose a new one, in [GitHub Discussions → Ideas](https://github.com/microsoft/eval-guide/discussions/categories/ideas);
items with the most interest move up.

## Now

- **Ready for outside contributors.** Issue and PR templates, `good first issue` labels, Discussions, and
  GitHub Releases for every version, so it is easy to follow along and pitch in.
- **Five-minute first run.** A guided path from install to a first eval plan on
  [`workshop/sample-agent.yaml`](workshop/sample-agent.yaml).

## Next

- **Agent improvement loop.** The method is now in
  [`skills/eval-guide/improvement-loop.md`](skills/eval-guide/improvement-loop.md): one change at a time,
  kept only when the evals prove it, and real conversations turned into new cases. Next is a skill that
  runs it: analyze production conversations, draft one change as a redline, rerun the affected sets with
  the holdout, and keep or undo the change (`/agent-improvement-loop`).
- **Run evals in CI.** A headless command and a config file so the Stage 3 run and Stage 4 verdict work
  without a chat session, plus a GitHub Action that posts the SHIP / ITERATE / BLOCK verdict on pull requests.
- **More agent platforms.** Adapters beyond Copilot Studio DirectLine, starting with any HTTP endpoint,
  so teams building on other agent frameworks can use the same methodology.
- **More coding assistants.** Keep Claude Code and GitHub Copilot first-class, and make the skills usable
  from other tools that read `AGENTS.md`.

## Later

- **Extensions.** A documented format for community-contributed graders, scenario packs (eval sets for a
  domain such as HR, IT help desk, or customer support), and result exporters, with a catalog that marks
  official and community entries.
- **Production feedback.** Import traces from production (for example OpenTelemetry) so real failures
  become new test cases in the regression suite.

## Recently shipped

See [CHANGELOG.md](CHANGELOG.md) and [Releases](https://github.com/microsoft/eval-guide/releases).
