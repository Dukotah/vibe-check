// The check engine. Each check is a pure function over a parsed-DOM context and
// returns { status, detail, fix?, law? }. Status is one of: pass | warn | fail | info.
//
// This is the same battle-tested rule set that powers the ShipSafe web app
// (https://dukotah.github.io/shipsafe/), ported to run server-side in Node so it
// can gate CI. No network access beyond fetching the page itself.

/** Minimal CSS identifier escaper (linkedom has no global CSS.escape). */
function cssEscape(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, (ch) => "\\" + ch);
}

/** Best-effort accessible name for a link/button, mirroring the WCAG name-calc order. */
function accName(el) {
  const t = (el.textContent || "").replace(/\s+/g, " ").trim();
  if (t) return t;
  for (const a of ["aria-label", "title"]) {
    const v = el.getAttribute(a);
    if (v && v.trim()) return v.trim();
  }
  if (el.getAttribute("aria-labelledby")?.trim()) return "(labelledby)";
  const img = el.querySelector("img[alt]");
  if (img && (img.getAttribute("alt") || "").trim()) return img.getAttribute("alt").trim();
  if (el.querySelector("svg [aria-label], svg title")) return "(svg label)";
  return "";
}

/** True if any <a> on the page links to / is labeled by the given pattern. */
const hasLink = (c, re) =>
  [...c.doc.querySelectorAll("a")].some(
    (a) => re.test(a.textContent || "") || re.test(a.getAttribute("href") || "")
  );

export const CHECKS = {
  accessibility: [
    ["Page language declared", (c) => {
      const lang = c.doc.documentElement?.getAttribute("lang");
      return lang && lang.trim()
        ? { status: "pass", detail: `lang="${lang}"` }
        : { status: "fail", detail: "The <html> tag has no lang attribute.", fix: 'Add a language to your <html> tag — e.g. <html lang="en">. Screen readers need it to pronounce your page correctly.', law: "WCAG 3.1.1" };
    }],
    ["Images have alt text", (c) => {
      const imgs = [...c.doc.querySelectorAll("img")];
      if (!imgs.length) return { status: "info", detail: "No <img> elements found in the source." };
      const missing = imgs.filter((i) => !i.hasAttribute("alt"));
      return missing.length
        ? { status: "fail", detail: `${missing.length} of ${imgs.length} images have no alt attribute.`, fix: 'Add alt="" to decorative images and a short description to meaningful ones. Missing alt text is the single most-cited issue in ADA complaints.', law: "WCAG 1.1.1" }
        : { status: "pass", detail: `All ${imgs.length} images carry an alt attribute.` };
    }],
    ["Form fields are labeled", (c) => {
      const fields = [...c.doc.querySelectorAll("input,select,textarea")].filter(
        (el) => !["hidden", "submit", "button", "image", "reset"].includes((el.getAttribute("type") || "").toLowerCase())
      );
      if (!fields.length) return { status: "info", detail: "No form fields found in the source." };
      const bad = fields.filter((el) => {
        if (["aria-label", "aria-labelledby", "title"].some((a) => el.getAttribute(a)?.trim())) return false;
        if (el.id && c.doc.querySelector(`label[for="${cssEscape(el.id)}"]`)) return false;
        return !el.closest("label");
      });
      return bad.length
        ? { status: "fail", detail: `${bad.length} of ${fields.length} form fields have no associated label.`, fix: "Give every input a <label for> (or aria-label). A placeholder is not a label — it disappears on focus and screen readers may skip it.", law: "WCAG 1.3.1 / 4.1.2" }
        : { status: "pass", detail: `All ${fields.length} form fields are labeled.` };
    }],
    ["Links & buttons have names", (c) => {
      const controls = [...c.doc.querySelectorAll("a[href],button")];
      if (!controls.length) return { status: "info", detail: "No links or buttons found." };
      const empty = controls.filter((el) => !accName(el));
      return empty.length
        ? { status: "fail", detail: `${empty.length} of ${controls.length} links/buttons have no readable text or label (often icon-only buttons).`, fix: "Give icon-only controls an aria-label and make link text descriptive. A control a screen reader can't announce is unusable.", law: "WCAG 4.1.2" }
        : { status: "pass", detail: `All ${controls.length} links/buttons have an accessible name.` };
    }],
    ["Page has a title", (c) => {
      const t = (c.doc.title || "").trim();
      return t
        ? { status: "pass", detail: `"${t.slice(0, 72)}"` }
        : { status: "fail", detail: "The page has no <title>.", fix: "Add a descriptive <title> — it's the first thing a screen reader announces and your search-result headline.", law: "WCAG 2.4.2" };
    }],
    ["Heading structure", (c) => {
      const h1 = c.doc.querySelectorAll("h1").length;
      if (h1 === 0) return { status: "warn", detail: "No <h1> found.", fix: "Add exactly one <h1> describing the page; use <h2>/<h3> for sections. Headings are how screen-reader users navigate.", law: "WCAG 1.3.1" };
      if (h1 > 1) return { status: "warn", detail: `${h1} <h1> elements — there should be one.`, fix: "Use a single <h1>, then <h2>/<h3> beneath it.", law: "WCAG 1.3.1" };
      return { status: "pass", detail: "Exactly one <h1>." };
    }],
    ["Mobile viewport", (c) =>
      c.doc.querySelector('meta[name="viewport"]')
        ? { status: "pass", detail: "Responsive viewport meta present." }
        : { status: "warn", detail: "No viewport meta tag.", fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> so the page is usable and zoomable on phones.', law: "WCAG 1.4.10" }],
    ["Main landmark", (c) =>
      c.doc.querySelector('main,[role="main"]')
        ? { status: "pass", detail: "<main> landmark present." }
        : { status: "warn", detail: "No <main> landmark.", fix: "Wrap your primary content in <main> so assistive tech can jump straight to it.", law: "WCAG 1.3.1" }],
  ],
  privacy: [
    ["Privacy policy linked", (c) =>
      hasLink(c, /privacy/i)
        ? { status: "pass", detail: "A privacy-policy link was found." }
        : { status: "fail", detail: "No privacy-policy link found.", fix: "Publish a privacy policy and link it in your footer. Required under CCPA/GDPR if you collect any data — and often bundled into accessibility complaints.", law: "CCPA / GDPR" }],
    ["Cookie / consent notice", (c) => {
      const h = c.html.toLowerCase();
      const cmp = /cookiebot|onetrust|osano|termly|cookieyes|iubenda|usercentrics|klaro|cookie-?consent/.test(h);
      const trackers = /googletagmanager|gtag\(|google-analytics|fbevents|fbq\(|hotjar|clarity\.ms|mixpanel|segment\.com/.test(h);
      const banner = /cookie/.test(h) && /(accept|consent|agree|preferences|reject)/.test(h);
      if (cmp || banner) return { status: "pass", detail: "A cookie/consent mechanism appears to be present." };
      if (trackers) return { status: "fail", detail: "Tracking scripts were found but no cookie-consent notice.", fix: "You're loading trackers (GA, Meta Pixel, etc.) without a consent banner — a direct GDPR/CCPA exposure. Add a consent notice or remove the trackers.", law: "GDPR / ePrivacy" };
      return { status: "info", detail: "No obvious trackers and no consent banner — usually fine for a static site." };
    }],
    ["Terms of service linked", (c) =>
      hasLink(c, /terms|conditions/i)
        ? { status: "pass", detail: "A terms/conditions link was found." }
        : { status: "warn", detail: "No terms-of-service link found.", fix: "Add a Terms of Service link, especially if users can sign up, buy, or submit content." }],
    ["Contact path", (c) =>
      ([...c.doc.querySelectorAll("a")].some((a) => /^mailto:/i.test(a.getAttribute("href") || "")) || hasLink(c, /contact/i))
        ? { status: "pass", detail: "A contact link or email was found." }
        : { status: "warn", detail: "No contact link or email found.", fix: "Give visitors a clear way to reach you. Its absence is a trust and sometimes a legal red flag." }],
    ["Accessibility statement", (c) =>
      hasLink(c, /accessib/i)
        ? { status: "pass", detail: "An accessibility statement link was found." }
        : { status: "warn", detail: "No accessibility statement.", fix: "Publish an accessibility statement with a contact for issues. It signals good-faith effort and is shown to reduce demand-letter risk." }],
  ],
  schema: [
    ["Structured data (schema.org)", (c) => {
      const blocks = [...c.doc.querySelectorAll('script[type="application/ld+json"]')];
      if (!blocks.length) return { status: "warn", detail: "No JSON-LD structured data found.", fix: "Add schema.org JSON-LD (Organization, WebSite, Product…) so Google can show rich results.", law: "SEO" };
      const broken = blocks.filter((b) => {
        try { JSON.parse(b.textContent); return false; } catch { return true; }
      });
      return broken.length
        ? { status: "fail", detail: `${broken.length} of ${blocks.length} JSON-LD blocks contain invalid JSON.`, fix: "A broken JSON-LD block is silently ignored by Google — validate it (usually a stray comma or unescaped quote).", law: "SEO" }
        : { status: "pass", detail: `${blocks.length} valid JSON-LD block(s).` };
    }],
    ["Meta description", (c) => {
      const v = c.doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim();
      return v
        ? { status: "pass", detail: `${v.length} characters.` }
        : { status: "warn", detail: "No meta description.", fix: "Add a 120–160 character meta description — it's your search-result pitch.", law: "SEO" };
    }],
    ["Open Graph tags", (c) => {
      const ogt = c.doc.querySelector('meta[property="og:title"]');
      const ogi = c.doc.querySelector('meta[property="og:image"]');
      return ogt && ogi
        ? { status: "pass", detail: "og:title and og:image present." }
        : { status: "warn", detail: `Missing ${[!ogt && "og:title", !ogi && "og:image"].filter(Boolean).join(" + ")}.`, fix: "Add Open Graph tags so shared links show a title and preview image instead of a blank box.", law: "SEO" };
    }],
    ["Canonical URL", (c) =>
      c.doc.querySelector('link[rel="canonical"]')
        ? { status: "pass", detail: "Canonical link present." }
        : { status: "info", detail: "No canonical link (fine for a single-page site)." }],
  ],
  trust: [
    ["HTTPS", (c) =>
      c.u.protocol === "https:"
        ? { status: "pass", detail: "Served over HTTPS." }
        : { status: "fail", detail: "Site is not using HTTPS.", fix: "Serve over HTTPS — browsers flag HTTP sites as 'Not secure', which tanks trust and SEO.", law: "Security" }],
    ["Favicon", (c) =>
      c.doc.querySelector('link[rel~="icon"],link[rel="shortcut icon"]')
        ? { status: "pass", detail: "Favicon declared." }
        : { status: "info", detail: "No favicon — minor, but it makes tabs and bookmarks look unfinished." }],
    ["No mixed content", (c) => {
      if (c.u.protocol !== "https:") return { status: "info", detail: "N/A (site is not HTTPS)." };
      const insecure = [...c.doc.querySelectorAll("[src],[href]")]
        .map((e) => e.getAttribute("src") || e.getAttribute("href") || "")
        .filter((r) => /^http:\/\//i.test(r));
      return insecure.length
        ? { status: "warn", detail: `${insecure.length} resource(s) loaded over insecure http://.`, fix: "Update http:// resource links to https:// — browsers block mixed content and warn users.", law: "Security" }
        : { status: "pass", detail: "No insecure http:// resources detected." };
    }],
  ],
};

export const CAT_META = {
  accessibility: { name: "Accessibility (ADA / WCAG)", legal: true, blurb: "Page language, alt text, form labels, accessible names, headings — the issues cited in ADA complaints." },
  privacy: { name: "Privacy & legal", legal: true, blurb: "Privacy policy, cookie consent, terms, contact path — frequently bundled into the same complaints." },
  schema: { name: "Schema & SEO", legal: false, blurb: "Structured data, meta description, Open Graph, canonical — quietly costs you search visibility." },
  trust: { name: "Trust signals", legal: false, blurb: "HTTPS, favicon, mobile viewport, mixed content — the basics that make a site look legitimate." },
};
