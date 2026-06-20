// Output formatters: terminal, json, sarif, markdown, and GitHub workflow annotations.

const ON = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code) => (s) => (ON ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = c(1), dim = c(2), red = c(31), green = c(32), yellow = c(33), cyan = c(36), grey = c(90);
const GLYPH = { fail: red("✖"), warn: yellow("▲"), pass: green("✔"), info: grey("·") };
const RISK_COLOR = { high: red, medium: yellow, low: green };

function gradeColor(grade) {
  return grade === "A" || grade === "B" ? green : grade === "C" || grade === "D" ? yellow : red;
}

/** Pretty, human-readable terminal report. */
export function terminal(r) {
  const lines = [];
  const gc = gradeColor(r.grade);
  const rc = RISK_COLOR[r.risk];
  lines.push("");
  lines.push(`  ${bold("vibe-check")} ${dim("·")} ${cyan(r.url)}`);
  lines.push(`  ${gc(bold(`Grade ${r.grade}`))}  ${dim("·")}  Health ${bold(r.health + "/100")}  ${dim("·")}  Demand-letter risk: ${rc(bold(r.risk.toUpperCase()))}`);
  lines.push("");

  for (const key of Object.keys(r.cats)) {
    const cat = r.cats[key];
    const order = { fail: 0, warn: 1, pass: 2, info: 3 };
    const rows = [...cat.results].sort((a, b) => order[a.status] - order[b.status]);
    lines.push(`  ${bold(cat.name)} ${dim("— " + cat.score + "/100")}`);
    for (const x of rows) {
      lines.push(`    ${GLYPH[x.status]} ${x.label}${x.detail ? dim(" — " + x.detail) : ""}`);
      if (x.fix && (x.status === "fail" || x.status === "warn")) {
        lines.push(`        ${dim("↳ " + x.fix)}${x.law ? grey("  [" + x.law + "]") : ""}`);
      }
    }
    lines.push("");
  }

  const { fail, warn, pass } = r.counts;
  lines.push(`  ${red(fail + " failed")}  ${yellow(warn + " warnings")}  ${green(pass + " passed")}`);
  lines.push(dim("  Heuristic guidance from your page's HTML source — not legal advice."));
  lines.push("");
  return lines.join("\n");
}

/** Machine-readable JSON. */
export function json(r) {
  return JSON.stringify(r, null, 2);
}

/** GitHub-flavored markdown for a PR comment or job summary. */
export function markdown(r) {
  const emoji = { fail: "❌", warn: "⚠️", pass: "✅", info: "·" };
  const out = [];
  out.push(`### vibe-check — \`${r.url}\``);
  out.push("");
  out.push(`**Grade ${r.grade}** · Health ${r.health}/100 · Demand-letter risk: **${r.risk.toUpperCase()}**`);
  out.push("");
  out.push(`${r.counts.fail} failed · ${r.counts.warn} warnings · ${r.counts.pass} passed`);
  for (const key of Object.keys(r.cats)) {
    const cat = r.cats[key];
    const flagged = cat.results.filter((x) => x.status === "fail" || x.status === "warn");
    if (!flagged.length) continue;
    out.push("");
    out.push(`#### ${cat.name} — ${cat.score}/100`);
    for (const x of flagged) {
      out.push(`- ${emoji[x.status]} **${x.label}** — ${x.detail || ""}${x.law ? ` _(${x.law})_` : ""}`);
      if (x.fix) out.push(`  - ${x.fix}`);
    }
  }
  out.push("");
  out.push(`<sub>Heuristic guidance from page source, not legal advice · <a href="https://github.com/Dukotah/vibe-check">vibe-check</a></sub>`);
  return out.join("\n");
}

/** SARIF 2.1.0 — uploadable to GitHub code scanning (Security tab). */
export function sarif(r) {
  const slug = (x) => `${x.category}/${x.label}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const flagged = r.findings.filter((f) => f.status === "fail" || f.status === "warn");
  const ruleMap = new Map();
  for (const f of flagged) {
    if (!ruleMap.has(slug(f))) {
      ruleMap.set(slug(f), {
        id: slug(f),
        name: f.label.replace(/[^a-zA-Z0-9]+/g, ""),
        shortDescription: { text: f.label },
        fullDescription: { text: f.fix || f.label },
        defaultConfiguration: { level: f.severity },
        properties: { category: f.category, law: f.law || undefined },
      });
    }
  }
  const results = flagged.map((f) => ({
    ruleId: slug(f),
    level: f.severity,
    message: { text: `${f.label}: ${f.detail || ""}${f.fix ? " — " + f.fix : ""}` },
    locations: [{ physicalLocation: { artifactLocation: { uri: r.url } } }],
  }));
  return JSON.stringify({
    $schema: "https://raw.githubusercontent.com/oasis-tcs/sarif-spec/main/sarif-2.1/schema/sarif-schema-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: {
        driver: {
          name: "vibe-check",
          informationUri: "https://github.com/Dukotah/vibe-check",
          version: "0.1.0",
          rules: [...ruleMap.values()],
        },
      },
      results,
    }],
  }, null, 2);
}

/** GitHub Actions workflow-command annotations (show inline in the Actions log). */
export function annotations(r) {
  const out = [];
  for (const f of r.findings) {
    if (f.status === "fail") out.push(`::error title=vibe-check: ${f.label}::${f.detail || ""}${f.fix ? " " + f.fix : ""}`);
    else if (f.status === "warn") out.push(`::warning title=vibe-check: ${f.label}::${f.detail || ""}${f.fix ? " " + f.fix : ""}`);
  }
  return out.join("\n");
}

export const FORMATTERS = { terminal, json, sarif, markdown, annotations };
