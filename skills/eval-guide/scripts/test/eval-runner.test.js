const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { parseCSV, loadMethodMap, normalizeQuestion, scoreTestCase, parseArgs } = require("../eval-runner.js");

function tmpDir(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eval-runner-"));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);
  return dir;
}

test("parseCSV handles quotes, commas, newlines, CRLF and BOM", () => {
  const csv = '﻿Question,Expected response\r\n"Hi, there","Line one\nLine ""two"""\r\nSecond,ok\r\n';
  const rows = parseCSV(csv);
  assert.deepStrictEqual(rows, [
    { question: "Hi, there", expected_response: 'Line one\nLine "two"' },
    { question: "Second", expected_response: "ok" },
  ]);
});

test("loadMethodMap reads methods from a -with-methods file", () => {
  const dir = tmpDir({
    "eval-cap-x-with-methods.csv": "Question,Expected response,Testing method\nWhat is PTO?,15 days,Compare meaning\n",
  });
  const map = loadMethodMap([path.join(dir, "eval-cap-x-with-methods.csv")]);
  assert.strictEqual(map.get(normalizeQuestion("  what is   PTO? ")), "Compare meaning");
});

test("--csv-dir runs import CSVs, uses -with-methods for lookup, skips old results", () => {
  const dir = tmpDir({
    "eval-cap-x.csv": "Question,Expected response\nQ1,A1\n",
    "eval-cap-x-with-methods.csv": "Question,Expected response,Testing method\nQ1,A1,Keyword match\n",
    "eval-results-2026-01-01.csv": "Category,Question,Expected response\nx,Q1,A1\n",
  });
  const args = parseArgs(["--directline-secret", "s", "--csv-dir", dir]);
  assert.deepStrictEqual(args.csvFiles.map((f) => path.basename(f)), ["eval-cap-x.csv"]);
  assert.deepStrictEqual(args.methodFiles.map((f) => path.basename(f)), ["eval-cap-x-with-methods.csv"]);
});

test("--csv-dir falls back to -with-methods files when they are the only CSVs", () => {
  const dir = tmpDir({
    "eval-cap-x-with-methods.csv": "Question,Expected response,Testing method\nQ1,A1,Exact match\n",
  });
  const args = parseArgs(["--directline-secret", "s", "--csv-dir", dir]);
  assert.deepStrictEqual(args.csvFiles.map((f) => path.basename(f)), ["eval-cap-x-with-methods.csv"]);
});

test("--model and --default-method are parsed", () => {
  const dir = tmpDir({ "a.csv": "Question,Expected response\nQ,A\n" });
  const args = parseArgs(["--directline-secret", "s", "--csv-dir", dir, "--model", "claude-opus-5-5", "--default-method", "Compare meaning"]);
  assert.strictEqual(args.model, "claude-opus-5-5");
  assert.strictEqual(args.defaultMethod, "Compare meaning");
});

test("code-based scorers need no API key", async () => {
  const none = { client: null, model: "x" };
  const kw = await scoreTestCase(none, { question: "q", expected: "refund, 30 days", actual: "Refunds within 30 days.", testingMethod: "Keyword match" });
  assert.strictEqual(kw.pass, true);
  const ex = await scoreTestCase(none, { question: "q", expected: "Yes", actual: " yes ", testingMethod: "Exact match" });
  assert.strictEqual(ex.pass, true);
});

test("Text similarity routes to the similarity judge, not the unknown-method fallback", async () => {
  const none = { client: null, model: "x" };
  const r = await scoreTestCase(none, { question: "q", expected: "a", actual: "b", testingMethod: "Text similarity" });
  assert.strictEqual(r.explanation, "No LLM scorer available");
});

test("LLM judge reads text blocks after a thinking block", async () => {
  const fake = {
    model: "claude-sonnet-4-6",
    client: {
      messages: {
        create: async () => ({
          stop_reason: "end_turn",
          content: [{ type: "thinking", thinking: "" }, { type: "text", text: "SCORE: 0.9\nRATIONALE: Same meaning." }],
        }),
      },
    },
  };
  const r = await scoreTestCase(fake, { question: "q", expected: "a", actual: "a", testingMethod: "Compare meaning" });
  assert.strictEqual(r.score, 0.9);
  assert.strictEqual(r.pass, true);
});

test("LLM judge uses refusal fallback on supported models and handles a refusal", async () => {
  let sent;
  const fake = {
    model: "claude-sonnet-5-5",
    client: {
      beta: { messages: { create: async (p) => { sent = p; return { stop_reason: "refusal", content: [] }; } } },
    },
  };
  const r = await scoreTestCase(fake, { question: "q", expected: "a", actual: "a", testingMethod: "General quality" });
  assert.strictEqual(sent.fallbacks, "default");
  assert.deepStrictEqual(sent.betas, ["server-side-fallback-2026-07-01"]);
  assert.strictEqual(r.score, null);
  assert.strictEqual(r.pass, null);
});
