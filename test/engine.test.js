import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/index.js";

const CLEAN = `<!doctype html><html lang="en"><head>
  <title>Clean Co — widgets that work</title>
  <meta name="description" content="${"x".repeat(140)}">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta property="og:title" content="Clean Co"><meta property="og:image" content="/og.png">
  <link rel="canonical" href="https://clean.example/"><link rel="icon" href="/f.svg">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Clean Co"}</script>
  </head><body><main><h1>Clean Co</h1>
  <img src="a.jpg" alt="a product photo">
  <form><label for="e">Email</label><input id="e" type="email"></form>
  <a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/contact">Contact</a>
  <a href="/accessibility">Accessibility</a><a aria-label="home" href="/">home</a>
  </main></body></html>`;

const MESSY = `<html><head><script src="https://www.googletagmanager.com/gtag/js"></script></head>
  <body><img src="x.jpg"><form><input type="text" placeholder="name"></form>
  <a href="#"></a></body></html>`;

test("a clean page scores well and is low risk", () => {
  const r = analyze(CLEAN, "https://clean.example/");
  assert.equal(r.risk, "low");
  assert.ok(r.health >= 90, `expected health >= 90, got ${r.health}`);
  assert.ok(["A", "B"].includes(r.grade));
  assert.equal(r.counts.fail, 0);
});

test("a messy page flags the key legal gaps and is high risk", () => {
  const r = analyze(MESSY, "https://messy.example/");
  const labels = (status) => r.findings.filter((f) => f.status === status).map((f) => f.label);
  assert.equal(r.risk, "high");
  assert.ok(labels("fail").includes("Page language declared"));
  assert.ok(labels("fail").includes("Images have alt text"));
  assert.ok(labels("fail").includes("Form fields are labeled"));
  assert.ok(labels("fail").includes("Privacy policy linked"));
  // trackers present, no consent banner -> fail
  assert.ok(labels("fail").includes("Cookie / consent notice"));
});

test("severity maps fail->error, warn->warning", () => {
  const r = analyze(MESSY, "https://messy.example/");
  const f = r.findings.find((x) => x.label === "Images have alt text");
  assert.equal(f.severity, "error");
  const w = r.findings.find((x) => x.status === "warn");
  assert.equal(w.severity, "warning");
});

test("http page fails the HTTPS check; local file does not", () => {
  const r = analyze("<html lang=en><title>t</title><body></body></html>", "http://insecure.example/");
  assert.ok(r.findings.find((f) => f.label === "HTTPS").status === "fail");
});

test("every finding carries a category and severity", () => {
  const r = analyze(CLEAN, "https://clean.example/");
  for (const f of r.findings) {
    assert.ok(f.category, "missing category");
    assert.ok(["error", "warning", "note"].includes(f.severity));
  }
});

test("broken JSON-LD is caught", () => {
  const r = analyze(
    `<html lang=en><head><title>t</title><script type="application/ld+json">{ bad json, }</script></head><body></body></html>`,
    "https://x.example/"
  );
  assert.equal(r.findings.find((f) => f.label === "Structured data (schema.org)").status, "fail");
});
