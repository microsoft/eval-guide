#!/usr/bin/env node
/**
 * check-sync.js — Catch drift between the Claude Code skills, the GitHub Copilot
 * prompts, and the docs that describe them. Runs in CI; no dependencies.
 *
 *   node scripts/check-sync.js
 *
 * Checks:
 *   1. Every skills/<name>/SKILL.md has .github/prompts/<name>.prompt.md, and vice versa.
 *   2. Section headings match between each skill and its prompt (words "skill"/"prompt"
 *      are treated as equal). Intentional differences are listed in HEADING_EXCEPTIONS.
 *   3. VERSION, .claude-plugin/plugin.json, marketplace.json and the eval runner's
 *      package.json carry the same version.
 *   4. README.md, AGENTS.md, CLAUDE.md and .github/copilot-instructions.md name every skill.
 *   5. AGENTS.md and .github/copilot-instructions.md list all seven testing methods.
 *   6. Relative links in tracked Markdown files point at files that exist.
 */

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const rel = (...p) => path.join(ROOT, ...p);
const read = (...p) => fs.readFileSync(rel(...p), "utf-8");

const errors = [];
const fail = (msg) => errors.push(msg);

// The /eval-guide prompt is a condensed form of the orchestrator skill by design.
// Other entries list headings that exist on only one side on purpose.
const HEADING_EXCEPTIONS = {
  "eval-guide": "*",
  "eval-faq": [
    "## Purpose",
    "## X Routing — When to Suggest a Sibling X",
    "## X Routing — When to Suggest a Related X",
    "## Example invocations",
    "## Example questions",
  ],
};

const TESTING_METHODS = [
  "General quality",
  "Compare meaning",
  "Text similarity",
  "Exact match",
  "Keyword match",
  "Capability use",
  "Custom",
];

// 1. Skill <-> prompt pairing
const skills = fs
  .readdirSync(rel("skills"))
  .filter((d) => fs.existsSync(rel("skills", d, "SKILL.md")))
  .sort();
const prompts = fs
  .readdirSync(rel(".github", "prompts"))
  .filter((f) => f.endsWith(".prompt.md"))
  .map((f) => f.replace(/\.prompt\.md$/, ""))
  .sort();

for (const s of skills) {
  if (!prompts.includes(s)) fail(`skills/${s}/SKILL.md has no .github/prompts/${s}.prompt.md`);
}
for (const p of prompts) {
  if (!skills.includes(p)) fail(`.github/prompts/${p}.prompt.md has no skills/${p}/SKILL.md`);
}

// 2. Heading parity
function headings(file) {
  return fs
    .readFileSync(file, "utf-8")
    .split(/\r?\n/)
    .filter((l) => /^#{2,3} /.test(l))
    .map((l) => l.trim().replace(/\b(skill|prompt)s?\b/gi, "X"));
}
for (const s of skills.filter((x) => prompts.includes(x))) {
  const exc = HEADING_EXCEPTIONS[s];
  if (exc === "*") continue;
  const allowed = new Set(exc || []);
  const a = headings(rel("skills", s, "SKILL.md")).filter((h) => !allowed.has(h));
  const b = headings(rel(".github", "prompts", `${s}.prompt.md`)).filter((h) => !allowed.has(h));
  const onlyA = a.filter((h) => !b.includes(h));
  const onlyB = b.filter((h) => !a.includes(h));
  if (onlyA.length || onlyB.length) {
    fail(
      `Headings differ between skills/${s}/SKILL.md and .github/prompts/${s}.prompt.md` +
        (onlyA.length ? `\n      only in SKILL.md: ${onlyA.join(" | ")}` : "") +
        (onlyB.length ? `\n      only in prompt:   ${onlyB.join(" | ")}` : "") +
        "\n      Update both files, or add the heading to HEADING_EXCEPTIONS in scripts/check-sync.js if the difference is intentional."
    );
  }
}

// 3. Versions
const version = read("VERSION").trim();
const versions = {
  "VERSION": version,
  ".claude-plugin/plugin.json": JSON.parse(read(".claude-plugin", "plugin.json")).version,
  ".claude-plugin/marketplace.json": (JSON.parse(read(".claude-plugin", "marketplace.json")).plugins || [])[0]?.version,
  "skills/eval-guide/scripts/package.json": JSON.parse(read("skills", "eval-guide", "scripts", "package.json")).version,
};
for (const [file, v] of Object.entries(versions)) {
  if (v !== version) fail(`${file} has version ${v}, but VERSION is ${version}`);
}

// 4. Docs name every skill
for (const doc of ["README.md", "AGENTS.md", "CLAUDE.md", ".github/copilot-instructions.md"]) {
  const text = read(doc);
  for (const s of skills) {
    if (!text.includes(s)) fail(`${doc} does not mention the ${s} skill`);
  }
}

// 5. Testing methods listed in the cross-tool instruction files
for (const doc of ["AGENTS.md", ".github/copilot-instructions.md"]) {
  const text = read(doc);
  for (const m of TESTING_METHODS) {
    if (!text.includes(m)) fail(`${doc} does not list the "${m}" testing method`);
  }
}

// 6. Relative Markdown links
let mdFiles;
try {
  mdFiles = execSync("git ls-files '*.md'", { cwd: ROOT, encoding: "utf-8" }).split("\n").filter(Boolean);
} catch {
  mdFiles = [];
}
const linkRe = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
for (const f of mdFiles) {
  const text = fs.readFileSync(rel(f), "utf-8").replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  for (const m of text.matchAll(linkRe)) {
    const target = m[1];
    if (/^([a-z]+:|#|mailto:)/i.test(target) || target.includes("<")) continue;
    const clean = decodeURIComponent(target.split("#")[0]);
    if (!clean) continue;
    const abs = path.resolve(ROOT, path.dirname(f), clean);
    if (!fs.existsSync(abs)) fail(`${f} links to ${target}, which does not exist`);
  }
}

if (errors.length) {
  console.error(`check-sync: ${errors.length} problem(s)\n`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`check-sync: OK (${skills.length} skills, ${mdFiles.length} Markdown files, version ${version})`);
