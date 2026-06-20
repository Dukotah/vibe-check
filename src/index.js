// Programmatic API.
//
//   import { audit, analyze } from "vibe-check";
//   const report = await audit("https://example.com");
//   const report2 = analyze(htmlString, "https://example.com");

import { analyze } from "./analyze.js";
import { load } from "./load.js";

export { analyze } from "./analyze.js";
export { CHECKS, CAT_META } from "./checks.js";

/**
 * Fetch (or read) a target and return its report.
 * @param {string} target  a URL (https://…) or a local HTML file path
 * @param {object} [opts]
 * @param {number} [opts.timeout]  fetch timeout in ms (default 20000)
 */
export async function audit(target, opts = {}) {
  const { html, url, display } = await load(target, opts);
  return analyze(html, url, { display });
}
