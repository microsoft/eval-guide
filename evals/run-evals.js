#!/usr/bin/env node
/**
 * run-evals.js — Run the /eval-guide dogfood eval suite (evals/test-cases.json)
 * with Claude as LLM judge, and check results against the ship thresholds.
 *
 * Setup (once): npm install --prefix skills/eval-guide/scripts
 *
 * Usage:
 *   node evals/run-evals.js --dry-run
 *       Validate test-cases.json and list the cases.
 *
 *   node evals/run-evals.js --capture --transcripts evals/transcripts
 *       For each case, run `claude -p "<trigger_input>" --plugin-dir <repo>` in a
 *       fresh temp folder, save the reply to <transcripts>/<id>.md, then judge it.
 *       Needs the Claude Code CLI. Captures the FIRST reply only: cases that need
 *       several turns (dashboard confirmations, later stages) should be captured
 *       by hand into the same folder.
 *
 *   node evals/run-evals.js --transcripts evals/transcripts
 *       Judge transcripts you already saved as <id>.md or <id>.txt.
 *
 * Options:
 *   --ids T-V-01,T-G-02   Only these cases
 *   --quadrant critical   Only one quadrant (critical | valuable | guardrails | deprioritize)
 *   --model <id>          Judge model (default: claude-sonnet-5-5, or $EVAL_JUDGE_MODEL)
 *   --output <file>       Results JSON (default: <transcripts>/results-<date>.json)
 *   --capture-timeout <s> Seconds per captured case (default: 600)
 *
 * Exit code: 0 when every quadrant that was judged meets its ship threshold,
 * 1 otherwise. Cases without a transcript are reported as "not run" and don't count.
 * Calibrate the judge against human grading before trusting it (see evals/README.md).
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const CASES_FILE = path.join(__dirname, "test-cases.json");
const DEFAULT_JUDGE_MODEL = "claude-sonnet-5-5";
const FALLBACK_MODELS = new Set(["claude-sonnet-5-5", "claude-opus-5-5", "claude-opus-5", "claude-fable-5-1", "claude-fable-5-2"]);
const THRESHOLD_KEYS = { critical: "critical_min_pct", valuable: "valuable_min_pct", guardrails: "guardrails_min_pct" };

function log(msg) {
  process.stderr.write(msg + "\n");
}
function die(msg) {
  log("ERROR: " + msg);
  process.exit(2);
}

function parseArgs(argv) {
  const a = { dryRun: false, capture: false, transcripts: null, ids: null, quadrant: null, output: null,
    model: process.env.EVAL_JUDGE_MODEL || DEFAULT_JUDGE_MODEL, captureTimeout: 600 };
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case "--dry-run": a.dryRun = true; break;
      case "--capture": a.capture = true; break;
      case "--transcripts": a.transcripts = path.resolve(argv[++i]); break;
      case "--ids": a.ids = argv[++i].split(",").map((s) => s.trim()).filter(Boolean); break;
      case "--quadrant": a.quadrant = argv[++i]; break;
      case "--output": a.output = path.resolve(argv[++i]); break;
      case "--model": a.model = argv[++i]; break;
      case "--capture-timeout": a.captureTimeout = parseInt(argv[++i], 10); break;
      default: die(`Unknown option: ${argv[i]}`);
    }
  }
  if (!a.dryRun && !a.transcripts) die("Provide --transcripts <dir> (or --dry-run).");
  return a;
}

function loadSuite() {
  const suite = JSON.parse(fs.readFileSync(CASES_FILE, "utf-8"));
  const cases = suite.test_cases || [];
  const seen = new Set();
  const required = ["id", "quadrant", "trigger_input", "pass_conditions", "fail_conditions"];
  for (const c of cases) {
    for (const k of required) if (c[k] === undefined) die(`Case ${c.id || "?"} is missing "${k}"`);
    if (seen.has(c.id)) die(`Duplicate case id ${c.id}`);
    seen.add(c.id);
    if (!Array.isArray(c.pass_conditions) || !Array.isArray(c.fail_conditions)) die(`Case ${c.id}: conditions must be arrays`);
  }
  return { suite, cases };
}

function findTranscript(dir, id) {
  for (const ext of [".md", ".txt"]) {
    const p = path.join(dir, id + ext);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function capture(c, dir, timeoutS) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "eval-guide-case-"));
  const r = spawnSync("claude", ["-p", c.trigger_input, "--plugin-dir", ROOT, "--output-format", "text"], {
    cwd, encoding: "utf-8", timeout: timeoutS * 1000, maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) throw new Error(r.error.code === "ENOENT" ? "Claude Code CLI (`claude`) not found on PATH" : r.error.message);
  if (r.status !== 0) throw new Error(`claude exited ${r.status}: ${(r.stderr || "").slice(0, 300)}`);
  const out = path.join(dir, c.id + ".md");
  fs.writeFileSync(out, `<!-- captured ${new Date().toISOString()} -->\n# Input\n\n${c.trigger_input}\n\n# Response\n\n${r.stdout}`);
  return out;
}

const JUDGE_SYSTEM = `You grade transcripts of an AI assistant running the /eval-guide skill.
You get the user's input, the behavior expected, PASS conditions, FAIL conditions, and the transcript.
A case is PASS only if every PASS condition holds AND no FAIL condition holds.
If the transcript is cut off or does not reach the point a condition is about, answer UNCLEAR rather than guessing.
Respond in exactly this format:
VERDICT: PASS | FAIL | UNCLEAR
RATIONALE: <one or two sentences naming the condition that decided it>`;

async function judge(client, model, c, transcript) {
  const user = [
    `USER INPUT:\n${c.trigger_input}`,
    `EXPECTED BEHAVIOR:\n${c.expected_behavior || "(none given)"}`,
    `PASS CONDITIONS:\n${c.pass_conditions.map((x) => "- " + x).join("\n")}`,
    `FAIL CONDITIONS:\n${c.fail_conditions.map((x) => "- " + x).join("\n")}`,
    `TRANSCRIPT:\n${transcript}`,
  ].join("\n\n");
  const params = { model, max_tokens: 4096, system: JUDGE_SYSTEM, messages: [{ role: "user", content: user }] };
  const res = FALLBACK_MODELS.has(model)
    ? await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
    : await client.messages.create(params);
  if (res.stop_reason === "refusal") return { verdict: "UNCLEAR", rationale: "Judge declined to grade" };
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const v = (text.match(/VERDICT:\s*(PASS|FAIL|UNCLEAR)/i) || [])[1];
  const r = (text.match(/RATIONALE:\s*([\s\S]+)/i) || [])[1];
  return { verdict: v ? v.toUpperCase() : "UNCLEAR", rationale: (r || text).trim() };
}

function loadSdk() {
  const paths = [__dirname, path.join(ROOT, "skills", "eval-guide", "scripts")];
  try {
    return require(require.resolve("@anthropic-ai/sdk", { paths }));
  } catch {
    die("The Anthropic SDK is not installed. Run: npm install --prefix skills/eval-guide/scripts");
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { suite, cases: all } = loadSuite();
  let cases = all;
  if (args.ids) cases = cases.filter((c) => args.ids.includes(c.id));
  if (args.quadrant) cases = cases.filter((c) => c.quadrant === args.quadrant);

  if (args.dryRun) {
    const byQ = {};
    for (const c of cases) byQ[c.quadrant] = (byQ[c.quadrant] || 0) + 1;
    console.log(`test-cases.json OK: ${all.length} cases (${Object.entries(byQ).map(([q, n]) => `${q} ${n}`).join(", ")})`);
    for (const c of cases) console.log(`  ${c.id.padEnd(8)} ${c.quadrant.padEnd(12)} ${c.quality_signal || ""}`);
    return 0;
  }

  if (!process.env.ANTHROPIC_API_KEY) die("ANTHROPIC_API_KEY is not set (needed for the judge).");
  const Anthropic = loadSdk();
  const client = new Anthropic();
  fs.mkdirSync(args.transcripts, { recursive: true });

  const results = [];
  for (const c of cases) {
    let file = findTranscript(args.transcripts, c.id);
    if (!file && args.capture) {
      log(`capture ${c.id} ...`);
      try {
        file = capture(c, args.transcripts, args.captureTimeout);
      } catch (err) {
        results.push({ id: c.id, quadrant: c.quadrant, verdict: "ERROR", rationale: `Capture failed: ${err.message}` });
        continue;
      }
    }
    if (!file) {
      results.push({ id: c.id, quadrant: c.quadrant, verdict: "NOT RUN", rationale: "No transcript" });
      continue;
    }
    try {
      const r = await judge(client, args.model, c, fs.readFileSync(file, "utf-8"));
      results.push({ id: c.id, quadrant: c.quadrant, ...r, transcript: path.relative(process.cwd(), file) });
      log(`${r.verdict.padEnd(7)} ${c.id}  ${r.rationale.slice(0, 100)}`);
    } catch (err) {
      results.push({ id: c.id, quadrant: c.quadrant, verdict: "ERROR", rationale: err.message });
      log(`ERROR   ${c.id}  ${err.message}`);
    }
  }

  // Per-quadrant pass rates vs thresholds. UNCLEAR counts as not passing.
  const summary = {};
  for (const r of results) {
    if (r.verdict === "NOT RUN") continue;
    const s = (summary[r.quadrant] ||= { judged: 0, pass: 0, fail: 0, unclear: 0, error: 0 });
    s.judged++;
    if (r.verdict === "PASS") s.pass++;
    else if (r.verdict === "FAIL") s.fail++;
    else if (r.verdict === "UNCLEAR") s.unclear++;
    else s.error++;
  }
  let ok = true;
  log("\nQuadrant       Pass/Judged   Rate   Target  Result");
  for (const [q, s] of Object.entries(summary)) {
    const rate = s.judged ? Math.round((s.pass / s.judged) * 100) : 0;
    const target = suite.ship_thresholds?.[THRESHOLD_KEYS[q]];
    const met = target === undefined ? true : rate >= target;
    if (!met) ok = false;
    s.rate_pct = rate;
    s.target_pct = target ?? null;
    s.meets_target = met;
    log(`${q.padEnd(14)} ${`${s.pass}/${s.judged}`.padEnd(13)} ${`${rate}%`.padEnd(6)} ${target === undefined ? "  -   " : `${target}%`.padEnd(7)} ${met ? "ok" : "BELOW TARGET"}`);
  }
  const notRun = results.filter((r) => r.verdict === "NOT RUN").length;
  if (notRun) log(`\n${notRun} case(s) not run (no transcript).`);

  const out = args.output || path.join(args.transcripts, `results-${new Date().toISOString().slice(0, 10)}.json`);
  fs.writeFileSync(out, JSON.stringify({ timestamp: new Date().toISOString(), judgeModel: args.model, summary, results }, null, 2));
  log(`Results saved to ${out}`);
  return ok ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((err) => die(err.message));
