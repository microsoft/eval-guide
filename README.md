# eval-guide

**Know whether your AI agent is ready to ship.** eval-guide walks you from "what should I even test?" to a SHIP / ITERATE / BLOCK verdict, inside the coding assistant you already use.

[![GitHub stars](https://img.shields.io/github/stars/microsoft/eval-guide?style=social)](https://github.com/microsoft/eval-guide/stargazers)
[![Latest release](https://img.shields.io/github/v/release/microsoft/eval-guide?sort=semver)](https://github.com/microsoft/eval-guide/releases)
[![CI](https://github.com/microsoft/eval-guide/actions/workflows/ci.yml/badge.svg)](https://github.com/microsoft/eval-guide/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Discussions](https://img.shields.io/github/discussions/microsoft/eval-guide)](https://github.com/microsoft/eval-guide/discussions)

AI agent evaluation toolkit for [Copilot Studio](https://copilotstudio.microsoft.com). Plan evals, generate test cases, interpret results, and triage failures — from Claude Code or GitHub Copilot.

Grounded in Microsoft's [Eval Scenario Library](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/evaluation-checklist), [Triage & Improvement Playbook](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/evaluation-iterative-framework), [Common Evaluation Approaches](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/architecture/common-evaluation-approaches), and MS Learn agent evaluation documentation.

### Why eval-guide

- **Methodology, not just a test runner.** Every stage follows Microsoft's 10-step agent evaluation playbook, and the skills explain their reasoning so your team learns the method as it goes.
- **Useful before your agent exists.** Discover, Plan and Generate work from a plain description of the agent. No running agent, no API keys.
- **Review in the browser, not in chat.** Each stage opens an editable review page; nothing is written until you approve it.
- **Free and open source.** MIT licensed. It runs in your own Claude Code or GitHub Copilot, so there is no extra service to pay for.

If eval-guide helps you ship a better agent, please ⭐ **star the repo**. It is how other agent builders find it, and it tells us what to keep investing in.

## Install

### Claude Code

```bash
claude plugin marketplace add microsoft/eval-guide
claude plugin install eval-guide@eval-guide
```

### GitHub Copilot

```bash
npx skills add microsoft/eval-guide
```

### Microsoft Copilot Cowork

Download `eval-guide-cowork-<version>.zip` from the [latest release](https://github.com/microsoft/eval-guide/releases/latest)
(or build it with `python scripts/build-cowork.py`), then in Cowork open **Plugins**, select **Add** > **Upload**,
and choose the file. Single-skill archives, sharing, organization-wide publishing and what works differently
in Cowork are in [cowork/README.md](cowork/README.md).

## Skills

| Skill | Command | What it does |
|-------|---------|-------------|
| **Eval Guide** | `/eval-guide` | Full eval lifecycle — discover, plan, generate, run, interpret. Start here. |
| **Eval Suite Planner** | `/eval-suite-planner` | Populated Eval Suite Template workbook plus an interactive HTML review page for eval sets, methods, gates, human inputs, and grader-validation notes |
| **Eval Generator** | `/eval-generator` | Test cases for single-response and conversation (multi-turn) evaluation modes |
| **Eval Result Interpreter** | `/eval-result-interpreter` | SHIP / ITERATE / BLOCK verdict with root cause classification |
| **Eval Triage & Improvement** | `/eval-triage-and-improvement` | Interactive diagnosis and remediation for failing evals |
| **Eval FAQ** | `/eval-faq` | Methodology questions answered from Microsoft's eval ecosystem |

## Quick start

```
> /eval-guide

Tell me about your agent — what does it do, who uses it, and what does "good" look like?
```

Works the same in both Claude Code and GitHub Copilot.

### Try it in five minutes on the sample agent

No agent of your own yet? The repo ships a realistic one, the [Contoso Benefits Assistant](workshop/sample-agent.yaml) (a RAG agent in Microsoft Teams). After installing:

```
> /eval-guide Plan and generate evals for the agent described in workshop/sample-agent.yaml
```

You get a risk tier, an eval plan with capability and trust & safety sets, pass-rate gates, and importable test-case CSVs, all from the description. In GitHub Copilot, attach `eval-guide.prompt.md` and reference the same file.

The toolkit walks you through five operational stages over Microsoft's ***Practical Guidance on Agent Evaluation* — 10-step playbook** (the canonical methodology spine, in `skills/eval-guide/playbook.md`):

| Stage | What happens | Playbook steps | Works without a running agent? |
|-------|-------------|----------------|-------------------------------|
| **0. Discover** | Articulate what the agent does, what success looks like, the eval objective, the agent's risk tier (5 factors), and the owner | Step 1 | Yes |
| **1. Plan** | Scope eval depth by agent architecture; plan capability vs trust & safety eval sets; set pass-rate targets and hard/soft gates; specify human inputs + source→ground-truth map | Steps 1, 4, 5 | Yes |
| **2. Generate & Baseline** | Produce capability and trust & safety test-case CSVs (single-response) or conversation blueprints (multi-turn) importable into Copilot Studio; design the regression partition | Steps 2, 3, 8 (design) | Yes |
| **3. Run** | Execute the baseline against a live agent | Step 6 | Needs running agent |
| **4. Interpret & Improve** | Triage results, classify each failure (eval-setup vs agent-quality), gate-based verdict, design the optimization loop, flag reusable assets | Steps 7, 9, 10 | Needs eval results |

Stages 0-2 work from just an agent description — no running agent required.

For Stage 3 you can run tests in Copilot Studio's Evaluation tab, or from the command line with `skills/eval-guide/scripts/eval-runner.js` (DirectLine + Claude as LLM judge). Run `npm install` in that folder once. The runner reads each case's testing method from the `-with-methods.csv` reference file next to the import CSVs, and `--model` picks the judge model.

## Interactive review

Review happens in your browser, not in a long chat back-and-forth. You review, edit inline, and confirm before the AI proceeds.

```
Stage complete → Review page opens → You review & edit → Confirm → Final artifacts generated
```

| When | What opens | What you can do |
|---|---|---|
| **Session start** | Orient snapshot (`dashboard/orient-dashboard.html`): where your agent sits on the Per-Agent Eval Maturity Model and what this session delivers | Read-only |
| **1. Plan** | Populated Eval Suite Template workbook plus an `eval-suite-<agent>-<date>-review.html` companion page | Edit workbook cells without changing template structure; use the page for the summary, eval-set explorer, TBD list, and review checklist |
| **2. Generate** | Interactive dashboard of test cases per eval set | Edit questions, expected responses, and methods; add or remove cases |
| **4. Interpret** | Interactive dashboard of the verdict, failure triage, root causes, and actions | Reclassify root causes, add comments |

Stage 0 (Discover) happens in conversation. Final deliverables (`.docx` reports, `.csv` test sets) are only generated **after you confirm**.

The Generate and Interpret dashboards are served by `skills/eval-guide/dashboard/serve.py` (Python standard library only) on a small localhost server at `http://localhost:3118`. Edits save to that server as you go. When you click **Approve & Continue** or **Incorporate Changes & Regenerate**, the feedback goes straight back to the AI, so there is no file to download or move.

Where no local server can run, as in Microsoft Copilot Cowork, `serve.py --handoff` writes the dashboard as a standalone HTML file instead. The buttons then show a short feedback block that you copy into the chat.

## Architecture-aware eval scoping

The toolkit automatically scopes evaluation depth based on your agent's architecture:

| Architecture | What gets tested |
|---|---|
| **Prompt-level** (simple Q&A, no knowledge sources) | Response quality, tone, boundaries, refusal behavior |
| **RAG / Knowledge-grounded** (has knowledge sources, no tools) | All of the above + retrieval accuracy, grounding, hallucination prevention |
| **Agentic** (multi-step, tool use, orchestration) | All of the above + tool selection, action correctness, error recovery, task completion |

A simple FAQ bot doesn't need tool-routing tests. A multi-step workflow agent does. The toolkit handles this so you test what actually matters.

## Single-response and conversation evaluation

The eval generator supports both modes:

- **Single-response** — one input, one output. Produces a CSV importable directly into Copilot Studio. Supports all 7 test methods (General Quality, Compare Meaning, Keyword Match, Text Similarity, Exact Match, Capability Use, Custom).
- **Conversation (multi-turn)** — multi-turn dialogues for agents that handle context-dependent, multi-step tasks. Produces a structured blueprint for creating conversation test sets in Copilot Studio. Supports General Quality, Keyword Match, Capability Use, and Custom.

The skill detects which mode fits your agent and recommends accordingly.

## Test data generation strategies

The planner recommends the right test data approach based on agent complexity:

| Approach | Best for |
|---|---|
| **Echo** | Single-turn Q&A, regression testing, deterministic checks |
| **Historical replay** | Model change comparisons, per-turn divergence analysis |
| **Synthesized personas** | Multi-step workflows, persona-dependent behavior, complex scenarios |

Most agents benefit from a hybrid: Echo for fast regression, Synthesized personas for realistic coverage.

## What each skill produces

| Skill | Artifacts |
|-------|-----------|
| `/eval-guide` | Workbook review plus Generate/Interpret dashboards, populated eval-suite workbook (.xlsx), test case CSVs, triage report (.docx) |
| `/eval-suite-planner` | Populated Eval Suite Template workbook plus interactive HTML review page with registry, gates, TBDs, baseline placeholders, and reusable candidates |
| `/eval-generator` | Copilot Studio-importable CSV (single-response) or conversation blueprint + .docx report |
| `/eval-result-interpreter` | SHIP/ITERATE/BLOCK verdict with root cause analysis and pattern detection |
| `/eval-triage-and-improvement` | Interactive remediation guidance with specific fixes per eval-set failure pattern |
| `/eval-faq` | Answers grounded in MS Learn, Eval Scenario Library, Triage Playbook |

## Enhanced experience with Copilot Studio plugin (Claude Code)

For the full experience — connecting to a live agent, pulling its configuration, and running tests against it — also install the [Copilot Studio plugin](https://github.com/microsoft/skills-for-copilot-studio):

```bash
claude plugin marketplace add microsoft/skills-for-copilot-studio
claude plugin install skills-for-copilot-studio@skills-for-copilot-studio
```

When both plugins are installed, `/eval-guide` can:
- Connect to your Copilot Studio agent via `/clone-agent` and pull its real topics, knowledge sources, and configuration
- Run test cases against the live agent via `/chat-with-agent`
- Ground the eval plan in what the agent actually does, not just what you describe

Without the Copilot Studio plugin (or when using GitHub Copilot), all skills work in **description-based mode** — you describe your agent and the skills generate plans and test cases from that description.

## Example workflows

**"I have an idea for an agent and want to know how to evaluate it"**
```
/eval-guide I'm building an HR policy bot that answers employee questions from our SharePoint knowledge base
```

**"I have a plan and need test cases"**
```
/eval-suite-planner Customer support agent handling refund requests, order tracking, and escalation to human agents
/eval-generator
```

**"My evals came back and I need to interpret them"**
```
/eval-result-interpreter
> [paste CSV results or attach file]
```

**"Some tests are failing and I don't know why"**
```
/eval-triage-and-improvement
> My agent scores 40% on knowledge grounding tests but 90% on general quality
```

**"Quick methodology question"**
```
/eval-faq How is evaluating a multi-step workflow different from a simple Q&A agent?
```

## Repository structure

```
eval-guide/
├── .claude-plugin/               # Claude Code plugin configuration
│   ├── plugin.json
│   └── marketplace.json
├── .github/
│   ├── ISSUE_TEMPLATE/           # Bug report and feature request forms
│   ├── PULL_REQUEST_TEMPLATE.md
│   ├── release.yml               # Categories for generated release notes
│   ├── copilot-instructions.md   # GitHub Copilot always-on instructions
│   ├── prompts/                  # GitHub Copilot prompt files (one per skill)
│   │   ├── eval-guide.prompt.md
│   │   ├── eval-suite-planner.prompt.md
│   │   ├── eval-generator.prompt.md
│   │   ├── eval-result-interpreter.prompt.md
│   │   ├── eval-triage-and-improvement.prompt.md
│   │   └── eval-faq.prompt.md
│   └── workflows/
│       ├── ci.yml                # Sync check, runner tests, eval-suite and dashboard checks
│       ├── release.yml           # Publishes a GitHub Release when VERSION changes on main
│       └── self-evals.yml        # Manual: run the dogfood evals with Claude Code + LLM judge
├── cowork/                       # Microsoft Copilot Cowork packaging
│   ├── README.md                 # Install, share and publish in Cowork; what works differently
│   ├── host-notes.md             # Notes the Cowork build adds to every skill
│   └── manifest-settings.json    # Microsoft 365 app manifest fields
├── bin/                          # CLI utilities
│   ├── eval-guide-update-check   # Version check (local vs GitHub remote)
│   ├── eval-guide-update-snooze  # Snooze upgrade reminders
│   ├── eval-guide-update-config  # Read/write ~/.eval-guide/config.yaml
│   └── eval-guide-sync-dev       # Sync a dev checkout into your user-level Claude install
├── evals/                        # Dogfood eval suite for /eval-guide itself
│   ├── README.md
│   ├── eval-plan.md
│   ├── test-cases.json
│   └── run-evals.js              # Capture transcripts + LLM judge vs ship thresholds
├── scripts/                      # Repo maintenance checks (run in CI)
│   ├── check-sync.js
│   ├── check-dashboards.py
│   └── build-cowork.py           # Packages the skills for Copilot Cowork and checks its limits
├── skills/                       # Claude Code skills (SKILL.md format)
│   ├── eval-guide/
│   │   ├── SKILL.md              # Orchestrator
│   │   ├── playbook.md           # Canonical 10-step methodology
│   │   ├── maturity-model.md     # Per-Agent Eval Maturity Model (outcome scorecard)
│   │   ├── USAGE.md
│   │   ├── eval-suite-template.md, plan-review-page.md, eval-setup-guide.md,
│   │   │   rerun-protocol.md, baseline-comparison-template.md,
│   │   │   improvement-loop.md   # Reference docs
│   │   ├── scripts/
│   │   │   ├── eval-runner.js    # Run evals via DirectLine, score with an LLM judge
│   │   │   ├── package.json      # Runner dependency (@anthropic-ai/sdk)
│   │   │   └── test/             # Runner unit tests
│   │   └── dashboard/            # Interactive review dashboards
│   │       ├── serve.py          # Dashboard generator + localhost server, or --handoff (stdlib only)
│   │       ├── build-orient.py   # Rebuilds the static orient dashboard
│   │       ├── orient-dashboard.html
│   │       ├── examples/         # Example stage data
│   │       └── templates/        # base, orient, discover, plan, generate, interpret
│   ├── eval-suite-planner/
│   ├── eval-generator/
│   ├── eval-result-interpreter/
│   ├── eval-triage-and-improvement/
│   └── eval-faq/
├── workshop/
│   └── sample-agent.yaml         # Contoso Benefits Assistant, a sample agent to try the toolkit on
├── eval-driven-development.html  # One-page visual of the end-to-end eval-driven process
├── AGENTS.md                     # Agent instructions (GitHub Copilot agent mode + other AI tools)
├── CLAUDE.md                     # Claude Code project instructions
├── CHANGELOG.md
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── README.md
├── ROADMAP.md                    # What's planned next; discuss in GitHub Discussions
├── SECURITY.md
├── SUPPORT.md                    # Where to ask questions and report bugs
└── VERSION                       # Current release version (semver)
```

## Methodology

This toolkit is grounded in Microsoft's ***Practical Guidance on Agent Evaluation* — a 10-step playbook**. The canonical spine lives in [`skills/eval-guide/playbook.md`](skills/eval-guide/playbook.md): plan the effort (risk tier) → build capability eval sets → build trust & safety eval sets → set pass-rate targets & gates → specify human inputs → run the baseline → iterate to diagnose → regression suite → optimization loop → save reusable assets. Supporting Microsoft sources:

- **[Eval Scenario Library](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/evaluation-checklist)** — 5 business-problem + 9 capability scenario types
- **[Triage & Improvement Playbook](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/evaluation-iterative-framework)** — root cause classification (eval-setup vs agent-quality)
- **[Common Evaluation Approaches](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/architecture/common-evaluation-approaches)** — Echo, Historical Replay, Synthesized Personas; code-based vs LLM-judge graders
- **[Evaluation Frameworks](https://learn.microsoft.com/en-us/microsoft-copilot-studio/guidance/architecture/evaluation-frameworks)** — scenario validation themes
- **MS Learn agent evaluation docs** — test methods, comparative testing, rubric-based grading

## Development

This is a content and plugin repo, so most changes are Markdown. A few checks keep the two surfaces (Claude Code skills and GitHub Copilot prompts) and the docs from drifting, and CI runs them on every pull request:

```bash
node scripts/check-sync.js                     # skills ↔ prompts, versions, docs, links
npm ci --prefix skills/eval-guide/scripts && npm test --prefix skills/eval-guide/scripts   # eval runner tests
node evals/run-evals.js --dry-run              # dogfood eval suite is well-formed
python scripts/check-dashboards.py             # example dashboards render
python scripts/build-cowork.py --check         # Copilot Cowork package is within Cowork's limits
```

To check that `/eval-guide` itself still behaves, run the dogfood eval suite in [`evals/`](evals/README.md), locally or through the manual **Self-evals** workflow. Release notes are in [CHANGELOG.md](CHANGELOG.md).

## Community and support

| I want to… | Go to |
|---|---|
| Ask a question or share how I use eval-guide | [GitHub Discussions](https://github.com/microsoft/eval-guide/discussions) |
| Report a bug | [Open a bug report](https://github.com/microsoft/eval-guide/issues/new?template=bug_report.yml) |
| Suggest a feature or a new eval scenario | [Open a feature request](https://github.com/microsoft/eval-guide/issues/new?template=feature_request.yml) |
| Report a security vulnerability | [SECURITY.md](SECURITY.md) (please don't open a public issue) |
| See what's planned | [ROADMAP.md](ROADMAP.md) |
| See what changed | [CHANGELOG.md](CHANGELOG.md) and [Releases](https://github.com/microsoft/eval-guide/releases) |

More detail on where to get help is in [SUPPORT.md](SUPPORT.md). To get notified of new releases, click **Watch → Custom → Releases** at the top of the repo.

## Contributing

Contributions are welcome, from fixing a typo to adding a new eval scenario. Issues labelled [`good first issue`](https://github.com/microsoft/eval-guide/labels/good%20first%20issue) are a good place to start. See [CONTRIBUTING.md](CONTRIBUTING.md) for how the repo is laid out, the checks to run, and how releases work. This project follows the [Microsoft Open Source Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
