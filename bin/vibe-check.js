#!/usr/bin/env node
import { parseArgs } from "node:util";
import { writeFile, appendFile } from "node:fs/promises";
import { audit } from "../src/index.js";
import { FORMATTERS } from "../src/report.js";

const VERSION = "0.1.0";

const HELP = `
vibe-check — vibe check your site before you ship it.

Catches the ADA/WCAG, privacy, and SEO gaps that AI-generated and no-code sites
ship with — and fails your CI before a demand letter does.

USAGE
  vibe-check <url-or-file> [more...] [options]

EXAMPLES
  vibe-check https://example.com
  vibe-check ./dist/index.html            # audit a build before deploy
  vibe-check https://example.com --format sarif -o results.sarif
  vibe-check https://a.com https://b.com --fail-on warning

OPTIONS
  -f, --format <fmt>   terminal | json | sarif | markdown   (default: terminal)
  -o, --output <file>  write the report to a file instead of stdout
      --fail-on <lvl>  exit non-zero on: error | warning | never   (default: error)
      --min-score <n>  also fail if health score is below n (0-100)
      --timeout <ms>   per-request fetch timeout                   (default: 20000)
      --annotate       emit GitHub Actions ::error/::warning annotations to stderr
      --summary        append a markdown report to $GITHUB_STEP_SUMMARY
  -h, --help           show this help
  -v, --version        print version

EXIT CODES
  0  all targets passed the gate
  1  a target failed the gate (findings at/above --fail-on, or below --min-score)
  2  a target could not be loaded (network/file error, JS-only page)
`;

function fail(msg) {
  process.stderr.write(`vibe-check: ${msg}\n`);
  process.exit(2);
}

const { values, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        format: { type: "string", short: "f", default: "terminal" },
        output: { type: "string", short: "o" },
        "fail-on": { type: "string", default: "error" },
        "min-score": { type: "string" },
        timeout: { type: "string", default: "20000" },
        annotate: { type: "boolean", default: false },
        summary: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (err) {
    fail(err.message);
  }
})();

if (values.help) { process.stdout.write(HELP); process.exit(0); }
if (values.version) { process.stdout.write(VERSION + "\n"); process.exit(0); }
if (!positionals.length) { process.stdout.write(HELP); process.exit(2); }

if (!FORMATTERS[values.format]) fail(`unknown --format "${values.format}" (use terminal | json | sarif | markdown)`);
if (!["error", "warning", "never"].includes(values["fail-on"])) fail(`--fail-on must be error | warning | never`);

const timeout = Number(values.timeout) || 20000;
const minScore = values["min-score"] != null ? Number(values["min-score"]) : null;
const failOn = values["fail-on"];

// Rank so "warning" gate also catches "error".
const RANK = { note: 0, warning: 1, error: 2 };
function gateFailed(report) {
  if (minScore != null && report.health < minScore) return true;
  if (failOn === "never") return false;
  const threshold = RANK[failOn];
  return report.findings.some((f) => RANK[f.severity] >= threshold && (f.status === "fail" || f.status === "warn"));
}

const reports = [];
let loadErrors = 0;
for (const target of positionals) {
  try {
    reports.push(await audit(target, { timeout }));
  } catch (err) {
    loadErrors++;
    process.stderr.write(`vibe-check: ${err.message}\n`);
  }
}

if (!reports.length) process.exit(2);

// Render. For multi-target runs, terminal/markdown concatenate; json/sarif need care.
const fmt = FORMATTERS[values.format];
let out;
if (values.format === "json") {
  out = JSON.stringify(reports.length === 1 ? reports[0] : reports, null, 2);
} else if (values.format === "sarif") {
  // Merge all targets into one SARIF run set.
  const merged = reports.map((r) => JSON.parse(FORMATTERS.sarif(r)).runs[0]);
  out = JSON.stringify({
    $schema: "https://raw.githubusercontent.com/oasis-tcs/sarif-spec/main/sarif-2.1/schema/sarif-schema-2.1.0.json",
    version: "2.1.0",
    runs: merged,
  }, null, 2);
} else {
  out = reports.map((r) => fmt(r)).join(values.format === "terminal" ? "\n" : "\n\n---\n\n");
}

if (values.output) {
  await writeFile(values.output, out + (out.endsWith("\n") ? "" : "\n"));
  process.stderr.write(`vibe-check: wrote ${values.format} report to ${values.output}\n`);
} else {
  process.stdout.write(out + "\n");
}

if (values.annotate) {
  for (const r of reports) {
    const a = FORMATTERS.annotations(r);
    if (a) process.stderr.write(a + "\n");
  }
}

if (values.summary && process.env.GITHUB_STEP_SUMMARY) {
  const md = reports.map((r) => FORMATTERS.markdown(r)).join("\n\n");
  await appendFile(process.env.GITHUB_STEP_SUMMARY, md + "\n");
}

const anyGateFailed = reports.some(gateFailed);
process.exit(anyGateFailed || loadErrors > 0 ? (anyGateFailed ? 1 : 2) : 0);
