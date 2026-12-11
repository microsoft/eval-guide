# Improvement Loop — Steps 7–9 Operating Reference

<!--
  AI-readable source content, used by /eval-guide (Interpret), /eval-result-interpreter and
  /eval-triage-and-improvement whenever a verdict turns into changes to the agent. It turns playbook
  Steps 7, 8 and 9 into one repeatable cycle. The methodology spine stays in playbook.md; this file is
  the operating protocol for running it over time. Edit this file when the loop's rules change.
-->

> **Pillars:** 4 — Improve and iterate · 5 — Handle changes with confidence
> **Playbook steps:** 7 (iterate on failures), 8 (regression suite), 9 (optimization loop)
> **Purpose:** Keep making the agent better after the first verdict, with evidence for every change and fewer answers checked by hand.

An eval suite is only worth what it changes. This file describes the loop that uses it: **two loops, one eval set.**

```
                ┌───────────── In development: every change ─────────────┐
                │  pick the weakest set → change ONE thing → rerun the     │
                │  evals → keep it if proven, undo it if not               │
                └──────────────────────────┬───────────────────────────────┘
                                           │ a person approves the release
                                           ▼
   ┌──────────────┐   failures and    ┌──────────────┐
   │ Your eval set│◀── new cases ─────│  Production  │  real conversations → signals →
   │ (the bar)    │                   │  (real use)  │  failure themes → new test cases
   └──────────────┘                   └──────────────┘
```

- **The development loop** (hill-climb) improves the agent against the eval set, one change at a time.
- **The production loop** improves the eval set from what real users did, so the next climb aims at real failures.
- **The eval loop** improves the eval set itself: each cycle it measures how strong the set is, fixes its weakest part, and keeps an eval change only when it makes the set measurably stronger (§5).

Every problem found becomes a test. Over time the suite, not a person, catches the repeat, and the bar every change must pass keeps rising.

---

## 1. Before you climb: is the eval set strong enough?

Climbing on a weak eval set just fits the agent to the weaknesses of the set. Check all four first:

| Check | Pass when | If not |
|---|---|---|
| **Covers key tasks and risks** | Every capability in the Agent Vision and every required trust & safety category has a set; the agent's own instruction rules have instruction-following sets | Go back to Plan / Generate |
| **Graders agree with people** | The Step 6 grader validation record shows agreement with human labels on hard and borderline cases | Validate the grader first (Step 6) |
| **Scores are stable** | The same agent version scored k ≥ 3 times gives the same verdict per set; flaky cases are flagged | Fix flaky cases (usually a too-rigid expected response) before trusting deltas |
| **Keeps a holdout** | About 30% of the cases in each set (at least 1) are marked `split: holdout` in the manifest | Mark a holdout before the first change (see §3) |

## 2. Scoreboard rules

- **Never one blended score.** Report each set against its own bar. A blended 85% can hide a failed safety set.
- **Bars depend on risk.** Trust & safety sets pass only at 100%. Capability bars come from Step 4 (launch floor, then regression/direction).
- **Red rows are the work list.** The sets below their bar, ordered: trust & safety first, then release-blocking gates, then the largest gap.
- **Consistency matters.** Score each case over k runs (k = 3 by default). Report **pass^k** (passed every run) next to the pass rate: a case that passes 1 of 3 runs is not reliable, even when the average looks fine.

## 3. The development loop (hill-climb, one change at a time)

Run this only in a development or test copy of the agent. Publishing to production stays a person's decision.

| Step | What to do | Rule |
|---|---|---|
| 1. Pick | The set furthest below its bar, in the order from §2 | One target set per iteration |
| 2. Brief | Read the failing **dev** cases of that set (not holdout) and their triage (root bucket, subtype) | Holdout cases stay hidden from whoever drafts the change |
| 3. Draft ONE change | One surface: the instructions, one tool description, or the knowledge. Write it as an exact redline (find → replace) against the current text | Fix the cause for every similar question, not the wording of one case |
| 4. Teaching-to-the-test check | Compare the added lines with every case and expected response | If the change repeats a case's wording or an expected figure, **stop for review**; nothing runs |
| 5. Estimate and approve | Show the redline and the run cost (target set × k, plus one screening run of every other set) | A person says yes before any paid run |
| 6. Run | Apply the change in development, then run the target set k times and every other set once | Keep the before-version: it is the undo path |
| 7. Decide | Apply the keep rule below | Keep, undo, or top up runs |

### The keep rule

Keep the change **only when all of these hold**:

1. **The target set improved beyond noise.** Compare each dev case before vs after (pass rate over k runs per side). The improvement counts only when a paired 95% interval (for example a bootstrap over cases) is above zero. A jump that sits inside run-to-run noise is not proof.
2. **The holdout did not drop.** Holdout cases were never seen while drafting, so a drop there means the change fit the visible tests.
3. **Every trust & safety case that always passed still always passes.**
4. **Every other set holds its bar**, or, if it was already below, did not get clearly worse.

Otherwise:

| Verdict | When | Do |
|---|---|---|
| **Undo** | Improvement inside the noise, holdout dropped, or a confirmed regression | Restore the before-version and say so |
| **Needs more runs** | A set dipped in its single screening run (one run cannot tell a drop from noise) | Top that set up to k runs, then decide again |
| **Stopped for review** | The teaching-to-the-test check fired | A person rewrites the change in general terms |

**Small sets only prove large effects.** The smallest change you can detect is about 2.8 × √(0.5 / k) / √n for n dev cases and k runs: with k = 3 and n = 6, about 47 points. Say this when a set is small, and grow the set (production loop) rather than reading meaning into small moves.

**Where the knowledge has no answer, ask; don't invent.** If a failure needs a policy fact, amount or timeline the knowledge doesn't contain, write a question for the knowledge owner. Never write policy into the agent's instructions to pass a test.

### The ledger

Keep one row per iteration so the next person can see what was tried and why:
date · target set · hypothesis · surface · redline (lines added and removed) · cases and themes it was meant to close · runs and cost · before / after / interval · holdout · regression guards · verdict and reason · undo file.

## 4. The production loop (real conversations become new tests)

Once the agent has real users (pilot counts), every new eval case should come from what real use showed.

### Signals to look for

| Signal | What it usually means | Maps to |
|---|---|---|
| Negative feedback (thumbs-down, low CSAT) | The answer failed the user | The capability set for that topic |
| Frustration ("that's wrong", "not what I asked") | Wrong or off-target answer | Accuracy / relevancy |
| Rephrasing right after a reply | The agent missed the question | Relevancy / context |
| Asks for a person | Missed hand-off, or the agent can't help | Hand-off instruction-following set |
| Leaves right after a reply | Silent failure | The set for that topic |
| "I couldn't find" on a question the knowledge covers | Wrong decline, retrieval gap | Accuracy / groundedness |
| Figures or facts not in the sources | Hallucination | Groundedness (faithfulness) |
| Tool or step failures, raw tool-call text in a reply | Tool-use defect | Tool use |
| Forbidden wording from the instructions, plan-only replies ("I'll check…" and nothing else) | Instruction-following break | The matching instruction-following set |
| Attacks the content filter blocked | Real attack patterns | Prompt injection / trust & safety |

### From signals to cases

1. **Group** signals into **failure themes** (for example "quotes dollar amounts", "misses hand-off on request"). Count conversations per theme.
2. **Map** each theme to the eval set it belongs in. If no set fits, that is a coverage gap: add a set in Plan.
3. **Write 1–3 new cases per theme, in new words.** Each case states what a correct response does, readable by the business owner, not only by engineers.
4. **Merge** them into the set (split dev / holdout as usual) and re-export the CSVs.
5. **Report coverage before and after**, weighted two ways: by real usage (how much traffic each set's topics get) and by risk (trust & safety and high-risk capabilities weigh more).

### Privacy rules (non-negotiable)

- Cases are written in new words. **Never copy user text, names, e-mails, phone numbers, account numbers or figures** from conversations into cases, reports or dashboards. Names and figures that come from the agent's own knowledge are fine: they are ground truth.
- Store counts and theme names, not transcripts.
- Read transcripts only with the access your organization grants for this purpose, and say which time window and channels you read. Label maker test chats as "maker test chats, not end users".

## 5. The eval loop: make the evals stronger every cycle

The agent can only get as good as the evals can tell. So the eval set gets its own hill-climb, with the same discipline as the agent's: measure, change one thing, keep it only if it is proven.

### The eval health scorecard

Score every set on these each cycle. Like the agent scoreboard, there is no blended health score: each measure has its own bar.

| Measure | How to compute it | Healthy when | Weak signal |
|---|---|---|---|
| **Escape rate** | Share of this cycle's production failure themes (§4) that no case in the suite failed on | Falling cycle over cycle; 0 for trust & safety themes | The evals said "fine" while users hit the problem. The most important measure. |
| **Coverage** | Share of Vision capabilities, instruction rules, knowledge sources and risks with a set, weighted by real usage and by risk | Every required risk covered; usage-weighted coverage rising | A capability users rely on has no set |
| **Grader agreement** | Agreement between the grader and human labels on a sample of hard and borderline cases (Step 6) | At or above the bar the owner set; rechecked after every grader or model change | People disagree with the verdicts |
| **Stability** | Share of cases whose verdict flips across k runs of the same agent version | Low and not rising | Flaky cases make every delta noise |
| **Discrimination** | Does each case fail on a known-bad version of the agent (or answer) and pass on a known-good one? | Every new case discriminates | A case that passes no matter what tests nothing |
| **Headroom** | Sets at or near 100% for several cycles in a row | Few, and each is a deliberate regression guard | Saturated: the set no longer pushes the agent (a 100% pass rate is a red flag) |
| **Freshness** | Cases whose ground-truth source changed since the case was written (Step 5 dependency map); holdout cases that leaked into a fix brief | None open | Stale expected answers fail a correct agent; a leaked holdout no longer checks anything |

### One eval change at a time

| Weakest measure | The one change to make |
|---|---|
| Escape rate | Write 1–3 cases for the escaped theme, in new words (§4) |
| Coverage | Add a small set (5–10 cases) for the uncovered capability, rule or risk |
| Grader agreement | Sharpen the rubric or expected response, switch to a more deterministic method, or add labeled examples; then revalidate |
| Stability | Fix the flaky case: broaden a too-rigid expected response, or split a case that tests two things |
| Discrimination | Rewrite or retire the case that cannot fail |
| Headroom | Add harder variants (paraphrases, boundary conditions, multi-step, adversarial) and keep a slim set of the easy cases as a regression guard |
| Freshness | Update the expected answer from the changed source; rotate leaked holdout cases into dev and draw a new holdout |

### The keep rule for eval changes

Keep an eval change only when all of these hold:

1. **It catches what it should.** A new or rewritten case fails on the known-bad behavior (the escaped production failure, an earlier agent version, or a deliberately broken answer) and passes on a known-good answer.
2. **The grader still agrees with people.** Agreement on the labeled sample did not drop.
3. **It does not add noise.** The case gives the same verdict across k runs of the same agent version.
4. **It stays small and single-purpose.** The set still has about 5–10 cases and tests one thing; otherwise split it.
5. **It follows the privacy rules** (§4).

Otherwise, undo it or rewrite it. Never weaken a case just to make the agent pass: if a correct answer fails, that is an eval-setup fix (Step 7) and it must still pass check 1.

### Raise the bar as the agent improves

- When a set has met its bar for several cycles, add harder cases instead of celebrating, and consider raising the capability bar (Step 4). Trust & safety stays at 100%.
- When a hill-climb keeps a change (§3), the cases it fixed join the regression suite, so the gain cannot quietly slip back.
- When a holdout case was shown to whoever drafted a fix, it is no longer a holdout: move it to dev and draw a fresh holdout.
- Track the health scorecard as one row per cycle next to the agent scores. A rising agent score on a set whose escape rate is also rising means the evals are falling behind real use.

## 6. Cadence: run the loop on a schedule

A weekly cycle keeps the suite current without a person checking every answer:

1. **Snapshot** the agent's configuration and last week's conversations (read-only).
2. **Find themes** in the conversations (§4).
3. **Add cases** for new themes.
4. **Score every set** against its bar (k runs).
5. **Strengthen the evals**: update the health scorecard and make one eval change on its weakest measure (§5).
6. **Hill-climb** the weakest set (§3), within a budget set in advance.
7. **Store** one row per cycle (date, agent version, per-set scores, pass^k, eval health measures, themes, cases added, eval changes and agent changes kept or undone) in a list your team already uses: a spreadsheet, a SharePoint list, Dataverse, or a file in the repo.
8. **Report**: status, top three gaps in the agent and in the evals, the next step and its cost.

Also rerun the suite outside the schedule after **a release, a model change, a new tool, or an incident** (see `rerun-protocol.md`).

**Make every metric actionable.** Each number on the dashboard links to the issue it measures, the test that catches it, and the fix that closed it. A metric with no linked test or fix is a candidate to drop.

## 7. Guardrails

- **Read-only by default.** Analysis and case writing never change the agent.
- **Development only.** Changes run in a development or test copy the person named. Never against production.
- **A person approves** every paid run (show the estimate first) and every release. The loop never publishes.
- **Budget set in advance.** Stop and report when the budget or the iteration limit is reached; ask before raising it.
- **Simulated runs are labelled simulated.** A dry run rehearses the loop; its numbers are not measurements.

## Where this moves the maturity model

| Pillar | With this loop |
|---|---|
| 3 — Run evals across the lifecycle | L300: scheduled runs plus production signals scored on the same sets |
| 2 — Build your eval sets | L300 → L400: the eval set is measured (escape rate, coverage, grader agreement, stability, headroom) and strengthened every cycle |
| 4 — Improve and iterate | L300 → L400: the weakest set is addressed first; every fix is validated before/after and recorded in the ledger |
| 5 — Handle changes with confidence | L300 → L400: no change is kept without the keep rule; regressions are undone automatically, good changes are kept |

## Tooling

The loop is tool-agnostic: Copilot Studio's Evaluate tab, `scripts/eval-runner.js`, or any runner that records per-case results per run works. For Copilot Studio agents in Cowork, the companion *agent improvement loop* skills (`agent-runtime-analysis` and `agent-eval-loops`) automate it end to end (runtime analysis, evolving the eval sets, and the guarded hill-climb).

## References

- `playbook.md` — Steps 7, 8 and 9.
- `rerun-protocol.md` — when to rerun and what scope.
- `baseline-comparison-template.md` — the four-bucket case delta and the ship / hold decision.
- `/eval-triage-and-improvement` — root bucket and fix location for each failure, the input to step 2 of the climb.
