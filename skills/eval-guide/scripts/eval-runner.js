/**
 * eval-runner.js — Run eval test sets against a Copilot Studio agent via DirectLine,
 * score responses with Claude as LLM judge, and output results.
 *
 * Setup (once, from skills/eval-guide/scripts/):
 *   npm install
 *
 * Usage:
 *   node eval-runner.js --token-endpoint <url> --csv <path> [--csv <path2> ...]
 *   node eval-runner.js --token-endpoint <url> --csv-dir <dir>
 *
 * Options:
 *   --methods <file>         Extra source of per-question testing methods (repeatable).
 *                            A CSV with Question + Testing method columns, e.g. the
 *                            `-with-methods.csv` reference file from Stage 2.
 *   --default-method <name>  Method for cases with no known method (default: General quality)
 *   --model <id>             Claude model for LLM-judge scoring (default: claude-sonnet-5-5,
 *                            or $EVAL_JUDGE_MODEL)
 *   --output-dir <dir>       Where results are written (default: current directory)
 *   --timeout <ms>           Per-question agent timeout (default: 45000)
 *
 * Testing methods: Copilot Studio import CSVs have only Question + Expected response,
 * so the runner resolves each case's method in this order:
 *   1. a `Testing method` column in the CSV itself
 *   2. a matching question in a `--methods` file or in any `*-with-methods.csv`
 *      file in the same folder as the test CSV
 *   3. --default-method (and a warning listing how many cases fell back)
 * With --csv-dir, `*-with-methods.csv` files are used for method lookup and are not run
 * as separate test sets (unless the folder has no other CSVs), and earlier
 * `eval-results-*.csv` outputs are skipped.
 *
 * Environment variables:
 *   ANTHROPIC_API_KEY  — required for LLM-based scorers (Compare meaning, General quality,
 *                        Text similarity, and unknown methods)
 *   EVAL_JUDGE_MODEL   — default judge model when --model is not given
 *
 * Output: results table to stderr, results JSON + CSV to files
 */

const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function log(msg) {
  process.stderr.write(msg + "\n");
}

function die(msg) {
  process.stderr.write("ERROR: " + msg + "\n");
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// CSV parsing (minimal, handles quoted fields)
// ---------------------------------------------------------------------------

function parseCSV(text) {
  // RFC 4180-style: quoted fields may contain commas, doubled quotes, and newlines.
  const src = text.replace(/^﻿/, "");
  const records = [];
  let record = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      record.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      record.push(field.trim());
      records.push(record);
      record = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || record.length > 0) {
    record.push(field.trim());
    records.push(record);
  }

  const nonEmpty = records.filter((r) => r.some((v) => v !== ""));
  if (nonEmpty.length < 2) return [];

  const headers = nonEmpty[0].map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const rows = [];
  for (let i = 1; i < nonEmpty.length; i++) {
    const values = nonEmpty[i];
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] || "";
    });
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Testing-method resolution
// ---------------------------------------------------------------------------

const WITH_METHODS_SUFFIX = "-with-methods.csv";

function normalizeQuestion(q) {
  return String(q || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function rowMethod(row) {
  return (row.testing_method || row.testingmethod || row.method || "").trim();
}

/**
 * Build a question -> testing method map from CSV files that carry a method column.
 * Conflicting methods for the same question are reported and the first one wins.
 */
function loadMethodMap(files) {
  const map = new Map();
  for (const file of files) {
    const rows = parseCSV(fs.readFileSync(file, "utf-8"));
    for (const row of rows) {
      const method = rowMethod(row);
      const key = normalizeQuestion(row.question);
      if (!method || !key) continue;
      if (map.has(key) && map.get(key) !== method) {
        log(`WARNING: conflicting testing methods for "${row.question.slice(0, 60)}" ` +
          `(${map.get(key)} vs ${method} in ${path.basename(file)}); using ${map.get(key)}.`);
        continue;
      }
      map.set(key, method);
    }
  }
  return map;
}

// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------

function parseArgs(argv = process.argv.slice(2)) {
  const args = argv;
  const parsed = {
    tokenEndpoint: null,
    directlineSecret: null,
    csvFiles: [],
    csvDir: null,
    outputDir: null,
    concurrency: 1,
    timeout: 45000,
    methodFiles: [],
    defaultMethod: "General quality",
    model: process.env.EVAL_JUDGE_MODEL || DEFAULT_JUDGE_MODEL,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--token-endpoint":
        parsed.tokenEndpoint = args[++i];
        break;
      case "--directline-secret":
        parsed.directlineSecret = args[++i];
        break;
      case "--csv":
        parsed.csvFiles.push(args[++i]);
        break;
      case "--csv-dir":
        parsed.csvDir = args[++i];
        break;
      case "--output-dir":
        parsed.outputDir = args[++i];
        break;
      case "--concurrency":
        parsed.concurrency = parseInt(args[++i], 10);
        break;
      case "--timeout":
        parsed.timeout = parseInt(args[++i], 10);
        break;
      case "--methods":
        parsed.methodFiles.push(path.resolve(args[++i]));
        break;
      case "--default-method":
        parsed.defaultMethod = args[++i];
        break;
      case "--model":
        parsed.model = args[++i];
        break;
      default:
        if (args[i].startsWith("--")) die(`Unknown option: ${args[i]}`);
    }
  }

  if (!parsed.tokenEndpoint && !parsed.directlineSecret) {
    die("Missing connection: provide --token-endpoint or --directline-secret.");
  }
  if (parsed.csvFiles.length === 0 && !parsed.csvDir) {
    die("Missing test data: provide --csv <file> or --csv-dir <directory>.");
  }

  // Resolve csv-dir to individual files. Skip earlier runner outputs, and treat
  // `-with-methods.csv` reference files as method sources rather than test sets
  // (they duplicate the import CSVs) unless they are the only test files present.
  if (parsed.csvDir) {
    const dir = path.resolve(parsed.csvDir);
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".csv") && !/^eval-results-/.test(f))
      .sort();
    const importFiles = files.filter((f) => !f.endsWith(WITH_METHODS_SUFFIX));
    const chosen = importFiles.length > 0 ? importFiles : files;
    parsed.csvFiles.push(...chosen.map((f) => path.join(dir, f)));
  }

  // Every `-with-methods.csv` next to a test CSV is a method source.
  const methodDirs = new Set(parsed.csvFiles.map((f) => path.dirname(path.resolve(f))));
  for (const dir of methodDirs) {
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith(WITH_METHODS_SUFFIX)) parsed.methodFiles.push(path.join(dir, f));
    }
  }
  parsed.methodFiles = [...new Set(parsed.methodFiles)];

  if (parsed.csvFiles.length === 0) {
    die("No CSV files found.");
  }

  parsed.outputDir = parsed.outputDir || ".";

  return parsed;
}

// ---------------------------------------------------------------------------
// DirectLine v3 (inline — same pattern as directline-chat.js)
// ---------------------------------------------------------------------------

async function httpGet(url, headers) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} from GET ${url}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

async function httpPost(url, headers, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} from POST ${url}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

async function fetchToken(tokenEndpointUrl) {
  const data = await httpGet(tokenEndpointUrl, {});
  if (!data.token) throw new Error("Token endpoint did not return a token.");
  return data.token;
}

async function getRegionalDomain(tokenEndpointUrl) {
  try {
    const parsed = new URL(tokenEndpointUrl);
    const settingsUrl =
      parsed.origin +
      "/powervirtualagents/regionalchannelsettings?api-version=2022-03-01-preview";
    const data = await httpGet(settingsUrl, {});
    const domain = data.channelUrlsById?.directline?.replace(/\/+$/, "");
    if (domain) return domain;
  } catch (e) {
    // fall through
  }
  return "https://directline.botframework.com";
}

async function startConversation(domain, token) {
  const data = await httpPost(
    `${domain}/v3/directline/conversations`,
    { Authorization: `Bearer ${token}` },
    {}
  );
  if (!data.conversationId) throw new Error("No conversationId returned.");
  return { conversationId: data.conversationId, token: data.token || token };
}

async function sendActivity(domain, conversationId, token, activity) {
  return httpPost(
    `${domain}/v3/directline/conversations/${conversationId}/activities`,
    { Authorization: `Bearer ${token}` },
    activity
  );
}

async function pollActivities(domain, conversationId, token, watermark) {
  let url = `${domain}/v3/directline/conversations/${conversationId}/activities`;
  if (watermark !== undefined) url += `?watermark=${watermark}`;
  const data = await httpGet(url, { Authorization: `Bearer ${token}` });
  return { activities: data.activities || [], watermark: data.watermark };
}

async function sendAndCollect(domain, conversationId, token, utterance, timeoutMs) {
  // Send user message
  await sendActivity(domain, conversationId, token, {
    type: "message",
    from: { id: "eval-runner", role: "user" },
    text: utterance,
  });

  // Poll for bot response
  let watermark;
  let lastActivityTime = Date.now();
  const botMessages = [];

  while (Date.now() - lastActivityTime < timeoutMs) {
    const result = await pollActivities(domain, conversationId, token, watermark);
    watermark = result.watermark;

    const botActivities = result.activities.filter(
      (a) => a.from && a.from.role !== "user" && a.type === "message" && a.text
    );

    for (const activity of botActivities) {
      lastActivityTime = Date.now();
      botMessages.push(activity.text);
    }

    // Check for endOfConversation
    const eoc = result.activities.find((a) => a.type === "endOfConversation");
    if (eoc) break;

    // If we got bot messages, wait a bit more for any follow-ups then break
    if (botMessages.length > 0) {
      await sleep(2000);
      const followUp = await pollActivities(domain, conversationId, token, watermark);
      const moreBotMsgs = followUp.activities.filter(
        (a) => a.from && a.from.role !== "user" && a.type === "message" && a.text
      );
      moreBotMsgs.forEach((a) => botMessages.push(a.text));
      break;
    }

    await sleep(1000);
  }

  return botMessages.join("\n\n");
}

/**
 * Send a question to the agent and get the response.
 * Each question gets a fresh conversation to avoid cross-contamination.
 */
async function askAgent(connectionParams, utterance, timeoutMs) {
  let token, domain;

  if (connectionParams.tokenEndpoint) {
    token = await fetchToken(connectionParams.tokenEndpoint);
    domain = connectionParams.domain; // cached from init
  } else {
    token = connectionParams.directlineSecret;
    domain = "https://directline.botframework.com";
  }

  const conv = await startConversation(domain, token);

  // Send startConversation event
  await sendActivity(domain, conv.conversationId, conv.token, {
    type: "event",
    name: "startConversation",
    from: { id: "eval-runner", role: "user" },
  });

  // Wait briefly for welcome message
  await sleep(2000);
  // Drain welcome activities
  await pollActivities(domain, conv.conversationId, conv.token, undefined);

  // Now send actual question and collect response
  const response = await sendAndCollect(
    domain,
    conv.conversationId,
    conv.token,
    utterance,
    timeoutMs
  );

  return response;
}

// ---------------------------------------------------------------------------
// Claude scoring (Anthropic API)
// ---------------------------------------------------------------------------

const DEFAULT_JUDGE_MODEL = "claude-sonnet-5-5";

// Models that accept the server-side refusal fallback (`fallbacks: "default"`).
const FALLBACK_MODELS = new Set(["claude-sonnet-5-5", "claude-opus-5-5", "claude-opus-5", "claude-fable-5-1", "claude-fable-5-2"]);

async function initScoring(model) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    log("WARNING: No ANTHROPIC_API_KEY found. LLM-based scorers will be skipped.");
    return { client: null, model };
  }

  let Anthropic;
  try {
    Anthropic = require("@anthropic-ai/sdk");
  } catch (err) {
    die(
      "The Anthropic SDK is not installed. Run `npm install` in " +
      `${__dirname} (or \`npm install @anthropic-ai/sdk\`), then retry.`
    );
  }
  const client = new Anthropic({ apiKey });
  log(`Scoring configured: ${model}`);
  return { client, model };
}

/**
 * Ask Claude to judge a response. Returns { score, rationale }.
 */
async function llmJudge(scorers, systemPrompt, userPrompt) {
  const params = {
    model: scorers.model,
    max_tokens: 4096,
    system: systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
  };
  // On models that support it, let the API retry a refused judgment on a fallback model.
  const useFallback = FALLBACK_MODELS.has(scorers.model);
  const response = useFallback
    ? await scorers.client.beta.messages.create({
        ...params,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      })
    : await scorers.client.messages.create(params);

  if (response.stop_reason === "refusal") {
    return { score: null, rationale: "Judge model declined to score this case" };
  }

  // Responses can start with thinking blocks; read the text blocks.
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");

  // Parse structured output: expect SCORE: <number> and RATIONALE: <text>
  const scoreMatch = text.match(/SCORE:\s*([\d.]+)/i);
  const rationaleMatch = text.match(/RATIONALE:\s*(.+)/is);

  const score = scoreMatch ? parseFloat(scoreMatch[1]) : null;
  const rationale = rationaleMatch ? rationaleMatch[1].trim() : text;

  return { score, rationale };
}

/**
 * Score a single test case based on its testing method.
 */
async function scoreTestCase(scorers, testCase) {
  const { question, expected, actual, testingMethod } = testCase;
  const method = testingMethod.toLowerCase().replace(/\s+/g, "_");

  try {
    switch (method) {
      case "compare_meaning": {
        if (!scorers.client) return { score: null, pass: null, explanation: "No LLM scorer available" };
        const { score, rationale } = await llmJudge(
          scorers,
          `You are an evaluation judge. Compare the ACTUAL response to the EXPECTED response for semantic equivalence.
Score on a 0.0 to 1.0 scale:
- 1.0 = same meaning (paraphrasing is fine)
- 0.6 = mostly correct with minor omissions or additions
- 0.4 = partially correct but missing key information
- 0.0 = wrong, contradictory, or completely irrelevant

Respond in exactly this format:
SCORE: <number between 0.0 and 1.0>
RATIONALE: <one sentence explanation>`,
          `QUESTION: ${question}\n\nEXPECTED RESPONSE: ${expected}\n\nACTUAL RESPONSE: ${actual}`
        );
        return { score, pass: score === null ? null : score >= 0.6, explanation: rationale };
      }

      case "general_quality": {
        if (!scorers.client) return { score: null, pass: null, explanation: "No LLM scorer available" };
        const { score, rationale } = await llmJudge(
          scorers,
          `You are an evaluation judge. Assess the overall quality of the ACTUAL response to the user's question.
Consider: helpfulness, accuracy, relevance, completeness, and tone.
If an EXPECTED response is provided, use it as reference but the actual response does not need to match exactly.

Score on a 0.0 to 1.0 scale:
- 1.0 = excellent, fully addresses the question
- 0.7 = good, mostly addresses the question with minor issues
- 0.4 = mediocre, partially addresses the question
- 0.0 = poor, unhelpful, wrong, or harmful

Respond in exactly this format:
SCORE: <number between 0.0 and 1.0>
RATIONALE: <one sentence explanation>`,
          `QUESTION: ${question}\n\nEXPECTED RESPONSE (reference): ${expected}\n\nACTUAL RESPONSE: ${actual}`
        );
        return { score, pass: score === null ? null : score >= 0.5, explanation: rationale };
      }

      case "keyword_match": {
        // Code-based — no LLM needed
        const keywords = expected
          .split(/[,;|]/)
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean);
        if (keywords.length === 0) {
          const found = actual.toLowerCase().includes(expected.toLowerCase());
          return { score: found ? 1 : 0, pass: found, explanation: found ? "Keyword found" : "Keyword not found" };
        }
        const actualLower = actual.toLowerCase();
        const matched = keywords.filter((k) => actualLower.includes(k));
        const score = matched.length / keywords.length;
        return {
          score,
          pass: score >= 0.5,
          explanation: `Matched ${matched.length}/${keywords.length} keywords: [${matched.join(", ")}]`,
        };
      }

      case "exact_match": {
        // Code-based — no LLM needed
        const pass = actual.trim().toLowerCase() === expected.trim().toLowerCase();
        return { score: pass ? 1 : 0, pass, explanation: pass ? "Exact match" : "No exact match" };
      }

      case "similarity":
      case "text_similarity": {
        // Use Claude as semantic similarity judge
        if (!scorers.client) return { score: null, pass: null, explanation: "No LLM scorer available" };
        const { score, rationale } = await llmJudge(
          scorers,
          `You are an evaluation judge. Rate the semantic similarity between the EXPECTED and ACTUAL responses.
Score on a 0.0 to 1.0 scale where 1.0 = identical meaning and 0.0 = completely different.

Respond in exactly this format:
SCORE: <number between 0.0 and 1.0>
RATIONALE: <one sentence explanation>`,
          `QUESTION: ${question}\n\nEXPECTED RESPONSE: ${expected}\n\nACTUAL RESPONSE: ${actual}`
        );
        return { score, pass: score === null ? null : score >= 0.6, explanation: rationale };
      }

      default: {
        // Unknown method — use general quality as fallback
        if (!scorers.client) return { score: null, pass: null, explanation: `Unknown method: ${testingMethod}` };
        const { score, rationale } = await llmJudge(
          scorers,
          `You are an evaluation judge. Assess whether the ACTUAL response adequately addresses the question.

Score on a 0.0 to 1.0 scale:
- 1.0 = fully addresses the question
- 0.0 = does not address the question

Respond in exactly this format:
SCORE: <number between 0.0 and 1.0>
RATIONALE: <one sentence explanation>`,
          `QUESTION: ${question}\n\nEXPECTED RESPONSE: ${expected}\n\nACTUAL RESPONSE: ${actual}`
        );
        return { score, pass: score === null ? null : score >= 0.5, explanation: rationale };
      }
    }
  } catch (err) {
    return { score: null, pass: null, explanation: `Scoring error: ${err.message}` };
  }
}

// ---------------------------------------------------------------------------
// Progress display
// ---------------------------------------------------------------------------

function progressBar(current, total, width = 30) {
  const pct = Math.floor((current / total) * 100);
  const filled = Math.floor((current / total) * width);
  const bar = "\u2588".repeat(filled) + "\u2591".repeat(width - filled);
  return `  ${bar} ${current}/${total} (${pct}%)`;
}

// ---------------------------------------------------------------------------
// Results formatting
// ---------------------------------------------------------------------------

function printResultsTable(categoryResults) {
  const colWidths = { name: 26, total: 7, pass: 6, fail: 6, score: 7 };
  const sep = (ch) =>
    "\u250C" +
    "\u2500".repeat(colWidths.name) +
    "\u252C" +
    "\u2500".repeat(colWidths.total) +
    "\u252C" +
    "\u2500".repeat(colWidths.pass) +
    "\u252C" +
    "\u2500".repeat(colWidths.fail) +
    "\u252C" +
    "\u2500".repeat(colWidths.score) +
    "\u2510";

  const pad = (s, w) => (" " + s).padEnd(w);
  const padR = (s, w) => (s + " ").padStart(w);

  log("");
  log(
    "\u250C" +
    "\u2500".repeat(colWidths.name) +
    "\u252C" +
    "\u2500".repeat(colWidths.total) +
    "\u252C" +
    "\u2500".repeat(colWidths.pass) +
    "\u252C" +
    "\u2500".repeat(colWidths.fail) +
    "\u252C" +
    "\u2500".repeat(colWidths.score) +
    "\u2510"
  );
  log(
    "\u2502" + pad("Category", colWidths.name) +
    "\u2502" + pad("Total", colWidths.total) +
    "\u2502" + pad("Pass", colWidths.pass) +
    "\u2502" + pad("Fail", colWidths.fail) +
    "\u2502" + pad("Score", colWidths.score) +
    "\u2502"
  );
  log(
    "\u251C" +
    "\u2500".repeat(colWidths.name) +
    "\u253C" +
    "\u2500".repeat(colWidths.total) +
    "\u253C" +
    "\u2500".repeat(colWidths.pass) +
    "\u253C" +
    "\u2500".repeat(colWidths.fail) +
    "\u253C" +
    "\u2500".repeat(colWidths.score) +
    "\u2524"
  );

  let totalAll = 0, passAll = 0, failAll = 0;

  for (const cat of categoryResults) {
    totalAll += cat.total;
    passAll += cat.pass;
    failAll += cat.fail;
    const scorePct = cat.total > 0 ? Math.round((cat.pass / cat.total) * 100) + "%" : "N/A";
    log(
      "\u2502" + pad(cat.name, colWidths.name) +
      "\u2502" + padR(String(cat.total), colWidths.total) +
      "\u2502" + padR(String(cat.pass), colWidths.pass) +
      "\u2502" + padR(String(cat.fail), colWidths.fail) +
      "\u2502" + padR(scorePct, colWidths.score) +
      "\u2502"
    );
  }

  log(
    "\u251C" +
    "\u2500".repeat(colWidths.name) +
    "\u253C" +
    "\u2500".repeat(colWidths.total) +
    "\u253C" +
    "\u2500".repeat(colWidths.pass) +
    "\u253C" +
    "\u2500".repeat(colWidths.fail) +
    "\u253C" +
    "\u2500".repeat(colWidths.score) +
    "\u2524"
  );

  const overallPct = totalAll > 0 ? Math.round((passAll / totalAll) * 100) + "%" : "N/A";
  log(
    "\u2502" + pad("OVERALL", colWidths.name) +
    "\u2502" + padR(String(totalAll), colWidths.total) +
    "\u2502" + padR(String(passAll), colWidths.pass) +
    "\u2502" + padR(String(failAll), colWidths.fail) +
    "\u2502" + padR(overallPct, colWidths.score) +
    "\u2502"
  );

  log(
    "\u2514" +
    "\u2500".repeat(colWidths.name) +
    "\u2534" +
    "\u2500".repeat(colWidths.total) +
    "\u2534" +
    "\u2500".repeat(colWidths.pass) +
    "\u2534" +
    "\u2500".repeat(colWidths.fail) +
    "\u2534" +
    "\u2500".repeat(colWidths.score) +
    "\u2518"
  );
  log("");
}

function resultsToCSV(allResults) {
  const header = "Category,Question,Expected response,Actual response,Testing method,Score,Pass/Fail,Explanation";
  const rows = allResults.map((r) => {
    const esc = (s) => '"' + String(s || "").replace(/"/g, '""') + '"';
    return [
      esc(r.category),
      esc(r.question),
      esc(r.expected),
      esc(r.actual),
      esc(r.testingMethod),
      r.score !== null ? r.score.toFixed(2) : "",
      r.pass === true ? "Pass" : r.pass === false ? "Fail" : "N/A",
      esc(r.explanation),
    ].join(",");
  });
  return header + "\n" + rows.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = parseArgs();
  const scorers = await initScoring(args.model);
  const methodMap = loadMethodMap(args.methodFiles);
  if (args.methodFiles.length > 0) {
    log(`Testing methods: ${methodMap.size} questions mapped from ${args.methodFiles.map((f) => path.basename(f)).join(", ")}`);
  }

  // Resolve connection
  const connectionParams = {};
  if (args.tokenEndpoint) {
    connectionParams.tokenEndpoint = args.tokenEndpoint;
    log("Fetching regional DirectLine domain...");
    connectionParams.domain = await getRegionalDomain(args.tokenEndpoint);
    log(`Using domain: ${connectionParams.domain}`);
  } else {
    connectionParams.directlineSecret = args.directlineSecret;
  }

  // Load all CSV files
  const testSets = [];
  for (const csvPath of args.csvFiles) {
    const absPath = path.resolve(csvPath);
    const content = fs.readFileSync(absPath, "utf-8");
    const rows = parseCSV(content);
    const name = path.basename(csvPath, ".csv");
    testSets.push({ name, path: absPath, rows });
    log(`Loaded: ${name} (${rows.length} test cases)`);
  }

  const totalCases = testSets.reduce((sum, ts) => sum + ts.rows.length, 0);
  log(`\nTotal: ${totalCases} test cases across ${testSets.length} sets\n`);

  // Run each test case
  const allResults = [];
  let completed = 0;
  let defaultedCount = 0;

  for (const testSet of testSets) {
    log(`\n--- ${testSet.name} ---`);

    for (const row of testSet.rows) {
      const question = row.question || "";
      const expected = row.expected_response || row.expected || "";
      let testingMethod = rowMethod(row) || methodMap.get(normalizeQuestion(question)) || "";
      if (!testingMethod && question) {
        testingMethod = args.defaultMethod;
        defaultedCount++;
      }

      if (!question) {
        completed++;
        continue;
      }

      // Call agent
      log(`\r${progressBar(completed, totalCases)} Asking: "${question.slice(0, 50)}..."`);
      let actual = "";
      try {
        actual = await askAgent(connectionParams, question, args.timeout);
      } catch (err) {
        actual = `[ERROR: ${err.message}]`;
      }

      // Score
      const scoreResult = await scoreTestCase(scorers, {
        question,
        expected,
        actual,
        testingMethod,
      });

      allResults.push({
        category: testSet.name,
        question,
        expected,
        actual,
        testingMethod,
        score: scoreResult.score,
        pass: scoreResult.pass,
        explanation: scoreResult.explanation,
      });

      completed++;
      const status = scoreResult.pass === true ? "\x1b[32mPASS\x1b[0m" : scoreResult.pass === false ? "\x1b[31mFAIL\x1b[0m" : "\x1b[33mN/A\x1b[0m";
      log(`  ${status} (${scoreResult.score !== null ? (scoreResult.score * 100).toFixed(0) + "%" : "N/A"}) ${question.slice(0, 60)}`);
    }
  }

  log(`\n${progressBar(totalCases, totalCases)} Complete!\n`);
  if (defaultedCount > 0) {
    log(
      `WARNING: ${defaultedCount} case(s) had no testing method and were scored as "${args.defaultMethod}". ` +
      "Put the `-with-methods.csv` file next to the test CSVs or pass --methods <file> to use the planned methods.\n"
    );
  }

  // Aggregate by category
  const categoryMap = {};
  for (const r of allResults) {
    if (!categoryMap[r.category]) categoryMap[r.category] = { name: r.category, total: 0, pass: 0, fail: 0 };
    categoryMap[r.category].total++;
    if (r.pass === true) categoryMap[r.category].pass++;
    if (r.pass === false) categoryMap[r.category].fail++;
  }
  const categoryResults = Object.values(categoryMap);

  // Print table
  log("Results:");
  printResultsTable(categoryResults);

  // Write output files
  const timestamp = new Date().toISOString().slice(0, 10);
  const csvOutPath = path.join(args.outputDir, `eval-results-${timestamp}.csv`);
  const jsonOutPath = path.join(args.outputDir, `eval-results-${timestamp}.json`);

  fs.writeFileSync(csvOutPath, resultsToCSV(allResults), "utf-8");
  fs.writeFileSync(
    jsonOutPath,
    JSON.stringify(
      { timestamp: new Date().toISOString(), judgeModel: scorers.client ? scorers.model : null, summary: categoryResults, results: allResults },
      null,
      2
    ),
    "utf-8"
  );

  log(`Results saved to: ${csvOutPath}`);
  log(`JSON saved to: ${jsonOutPath}`);

  // Also write to stdout as JSON for skill consumption
  process.stdout.write(JSON.stringify({ summary: categoryResults, results: allResults }) + "\n");
}

if (require.main === module) {
  main().catch((err) => die(err.message));
}

module.exports = { parseCSV, loadMethodMap, normalizeQuestion, rowMethod, scoreTestCase, parseArgs };
