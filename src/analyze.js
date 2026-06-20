import { parseHTML } from "linkedom";
import { CHECKS, CAT_META } from "./checks.js";

// pass counts full, warn half, fail zero; info is excluded from scoring.
const WEIGHT = { pass: 1, info: null, warn: 0.5, fail: 0 };

// How each finding status maps to a CI severity (used for --fail-on and SARIF).
const SEVERITY = { fail: "error", warn: "warning", pass: "note", info: "note" };

function gradeOf(h) {
  return h >= 90 ? "A" : h >= 80 ? "B" : h >= 70 ? "C" : h >= 55 ? "D" : "F";
}

/**
 * Run every check against a page and produce a structured report.
 * @param {string} html  raw HTML source
 * @param {string} url   absolute URL (used for HTTPS / mixed-content checks; pass a
 *                       file:// or https://local URL when auditing a local file)
 */
export function analyze(html, url, { display } = {}) {
  const { document: doc } = parseHTML(html);
  let u;
  try { u = new URL(url); } catch { u = new URL("https://local.invalid/"); }
  const ctx = { doc, html, url, u };

  const cats = {};
  const findings = [];
  let legalFails = 0;
  let a11y = 100;
  let priv = 100;

  for (const [key, list] of Object.entries(CHECKS)) {
    const results = list.map(([label, fn]) => {
      let r;
      try { r = fn(ctx); } catch { r = { status: "info", detail: "Could not evaluate." }; }
      return { label, category: key, severity: SEVERITY[r.status], ...r };
    });
    const scored = results.filter((r) => WEIGHT[r.status] !== null);
    const score = scored.length
      ? Math.round((scored.reduce((s, r) => s + WEIGHT[r.status], 0) / scored.length) * 100)
      : 100;
    cats[key] = { name: CAT_META[key].name, legal: CAT_META[key].legal, score, results };
    for (const r of results) findings.push(r);
    if (CAT_META[key].legal) legalFails += results.filter((r) => r.status === "fail").length;
    if (key === "accessibility") a11y = score;
    if (key === "privacy") priv = score;
  }

  let risk = "low";
  if (legalFails >= 3 || a11y < 50 || priv < 40) risk = "high";
  else if (legalFails >= 1 || a11y < 85) risk = "medium";

  const health = Math.round(
    (cats.accessibility.score + cats.privacy.score + cats.schema.score + cats.trust.score) / 4
  );

  const counts = {
    fail: findings.filter((f) => f.status === "fail").length,
    warn: findings.filter((f) => f.status === "warn").length,
    pass: findings.filter((f) => f.status === "pass").length,
    info: findings.filter((f) => f.status === "info").length,
  };

  return { url: display ?? url, health, grade: gradeOf(health), risk, cats, findings, counts };
}
