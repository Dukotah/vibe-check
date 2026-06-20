# vibe-check

**Vibe check your site before you ship it.**

A zero-config CLI and GitHub Action that catches the **ADA/WCAG, privacy, and SEO gaps** that AI‑generated and no‑code sites ship with — the exact things serial ADA filers scan for — and **fails your CI before a demand letter does**.

[![ci](https://github.com/Dukotah/vibe-check/actions/workflows/ci.yml/badge.svg)](https://github.com/Dukotah/vibe-check/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/vibe-check.svg)](https://www.npmjs.com/package/vibe-check)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![node](https://img.shields.io/badge/node-%E2%89%A518-brightgreen.svg)](package.json)

```console
$ npx vibe-check https://your-site.com
```

```
  vibe-check · https://your-site.com/
  Grade D  ·  Health 66/100  ·  Demand-letter risk: HIGH

  Accessibility (ADA / WCAG) — 56/100
    ✖ Page language declared — The <html> tag has no lang attribute.
        ↳ Add a language to your <html> tag — e.g. <html lang="en">.  [WCAG 3.1.1]
    ✖ Images have alt text — 1 of 2 images have no alt attribute.
        ↳ Add alt text. It's the single most-cited issue in ADA complaints.  [WCAG 1.1.1]
    ✖ Form fields are labeled — 1 of 1 form fields have no associated label.
        ↳ A placeholder is not a label — screen readers may skip it.  [WCAG 1.3.1 / 4.1.2]

  Privacy & legal — 40/100
    ✖ Privacy policy linked — No privacy-policy link found.  [CCPA / GDPR]
    ✖ Cookie / consent notice — Tracking scripts found but no consent banner.  [GDPR / ePrivacy]
  ...
  5 failed  5 warnings  9 passed
```

## Why

The AI‑coding wave (Lovable, Bolt, v0, Cursor, Replit) put millions of sites online built by people who never learned that a missing `lang` attribute, an unlabeled input, or no privacy policy is a *legal* problem, not a style nit. **4,600+ ADA web lawsuits were filed in 2024**, and AI‑generated sites are the softest targets.

Existing tools (axe, Lighthouse, pa11y) are excellent but **dev‑facing and accessibility‑only** — they never tell you about the privacy‑policy gap, the consent‑banner exposure, or frame any of it as risk. vibe-check combines **accessibility + privacy + SEO + trust** into one plain‑English report with a fix for every finding, and it’s built to live in CI.

## Quick start

```bash
# Audit a live URL
npx vibe-check https://your-site.com

# Audit a build output before you deploy (no network needed)
npx vibe-check ./dist/index.html

# Check several pages at once
npx vibe-check https://site.com https://site.com/pricing ./dist/about.html
```

No install, no signup, no API key. Runs in your terminal.

## In CI (GitHub Action)

```yaml
# .github/workflows/vibe-check.yml
name: vibe-check
on: [pull_request]
permissions:
  contents: read
  security-events: write   # to publish findings to the Security tab
jobs:
  vibe-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Dukotah/vibe-check@v1
        with:
          target: https://your-site.com   # or ./dist/index.html
          fail-on: error                   # error | warning | never
          min-score: 70                    # optional health-score floor
```

Findings are emitted as inline annotations, written to the **job summary**, and uploaded as **SARIF** so they show up in your repo’s **Security → Code scanning** tab.

## What it checks

| Category | Checks |
| --- | --- |
| **Accessibility (ADA / WCAG)** | page `lang`, image alt text, form‑field labels, accessible names on links/buttons, page `<title>`, heading structure, mobile viewport, `<main>` landmark |
| **Privacy & legal** | privacy‑policy link, cookie/consent notice vs. detected trackers, terms of service, contact path, accessibility statement |
| **Schema & SEO** | valid JSON‑LD structured data, meta description, Open Graph tags, canonical URL |
| **Trust signals** | HTTPS, favicon, mixed (insecure) content |

Each check returns **pass / warning / fail**, a one‑line explanation, and a concrete fix. The report rolls up to a 0–100 health score, an A–F grade, and a plain‑English “demand‑letter risk” rating.

## Output formats

```bash
vibe-check https://site.com --format terminal     # default, colorized
vibe-check https://site.com --format json -o report.json
vibe-check https://site.com --format sarif -o results.sarif
vibe-check https://site.com --format markdown     # for PR comments / summaries
```

| Flag | Description |
| --- | --- |
| `-f, --format` | `terminal` · `json` · `sarif` · `markdown` |
| `-o, --output` | write to a file instead of stdout |
| `--fail-on` | exit non‑zero on `error` (default), `warning`, or `never` |
| `--min-score` | also fail if the health score is below N |
| `--timeout` | per‑request fetch timeout in ms (default 20000) |
| `--annotate` | emit GitHub `::error`/`::warning` annotations |
| `--summary` | append a markdown report to `$GITHUB_STEP_SUMMARY` |

**Exit codes:** `0` passed · `1` gate failed · `2` could not load the target.

## Programmatic API

```js
import { audit, analyze } from "vibe-check";

const report = await audit("https://example.com");
console.log(report.grade, report.health, report.risk);
for (const f of report.findings) {
  if (f.status === "fail") console.log(f.category, f.label, "→", f.fix);
}

// Already have the HTML? Skip the fetch:
const report2 = analyze("<!doctype html>…", "https://example.com");
```

## How it works

vibe-check fetches your page’s **HTML source** and runs a set of deterministic, well‑understood heuristics against the parsed DOM — no headless browser, no flaky screenshots, one dependency. It reads *source* HTML, so it’s fast and CI‑friendly, but it does **not** execute JavaScript: a site that renders entirely client‑side will return little to scan (vibe-check tells you when that happens). Point it at your pre‑rendered/SSG output or a live URL for the fullest picture.

This is the same rule set that powers the hosted **[ShipSafe](https://dukotah.github.io/shipsafe/)** web app — paste a URL and get the report in your browser. vibe-check is the developer‑facing CLI/CI version.

## Honest disclaimer

vibe-check gives **heuristic guidance from your page’s HTML source — not legal advice**. Passing it does not make you ADA‑compliant or GDPR‑compliant; failing it flags real, common gaps worth fixing. For anything legally consequential, consult a professional and test with real assistive technology.

## License

MIT © Dukotah Hutcheon
