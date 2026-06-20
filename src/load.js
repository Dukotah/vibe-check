import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const UA = "vibe-check/0.1 (+https://github.com/Dukotah/vibe-check)";

/** Looks like a URL we should fetch rather than a path we should read. */
export function isUrl(target) {
  return /^https?:\/\//i.test(target);
}

/**
 * Resolve a target (URL or local file path) to { html, url }.
 * Local files get a synthetic https:// URL so HTTPS/mixed-content checks behave
 * sensibly when you're auditing a build output before deploy.
 */
export async function load(target, { timeout = 20000 } = {}) {
  if (isUrl(target)) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    let res;
    try {
      res = await fetch(target, { signal: ctrl.signal, redirect: "follow", headers: { "user-agent": UA } });
    } catch (err) {
      throw new Error(`Could not fetch ${target}: ${err.name === "AbortError" ? "timed out" : err.message}`);
    } finally {
      clearTimeout(t);
    }
    if (!res.ok) throw new Error(`Could not fetch ${target}: HTTP ${res.status} ${res.statusText}`);
    const html = await res.text();
    if (!html || html.replace(/\s/g, "").length < 40) {
      throw new Error(`${target} returned almost no HTML — it may render entirely client-side (JS), which a source scan can't see.`);
    }
    const url = res.url || target;
    return { html, url, display: url };
  }

  // Local file. Use a synthetic https:// URL so the HTTPS/mixed-content checks
  // don't penalize a build output, but display the real path to the user.
  const abs = resolve(target);
  let html;
  try {
    html = await readFile(abs, "utf8");
  } catch (err) {
    throw new Error(`Could not read ${target}: ${err.code === "ENOENT" ? "no such file" : err.message}`);
  }
  return { html, url: "https://local.invalid/", display: target };
}
