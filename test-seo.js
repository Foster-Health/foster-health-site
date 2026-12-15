const assert = require("node:assert");
const fs = require("node:fs");

// Static pages must carry the tags that search engines and link previews read.
const pages = ["index", "service", "copilot", "roi", "contact", "pdpm-rate-calculator", "states/index", "states/georgia"];
for (const page of pages) {
  const html = fs.readFileSync(`${page}.html`, "utf8");
  for (const marker of [
    'rel="canonical"',
    'property="og:title"',
    'name="twitter:card"',
    'type="application/ld+json"',
  ]) {
    assert(html.includes(marker), `${page}.html is missing ${marker}`);
  }
}

// The states map links every state page, and the sitemap lists each one.
const { STATE_SLUGS } = require("./lib/state-pages");
assert.strictEqual(STATE_SLUGS.length, 51, "50 states and DC");

// State rules go stale. After 90 days the pages hide a state's rules, and this check fails so
// that the data is re-checked before anything else is published. See scripts/states/README.md.
const { STALE_DAYS } = require("./scripts/states/watch");
const stateRules = JSON.parse(fs.readFileSync("data/states/rules.json", "utf8"));
const todayIso = new Date().toISOString().slice(0, 10);
const staleStates = stateRules
  .filter((rule) => !rule.checked_on || (Date.parse(todayIso) - Date.parse(rule.checked_on)) / 86400000 > STALE_DAYS)
  .map((rule) => `${rule.code} (${rule.checked_on || "never"})`);
// Rule text and source titles are public. Notes on how a researcher read a source stay out of them.
const READ_NOTE = /search (excerpt|snippet|summary|index)|\bnot read\b|not opened|could not be opened|HTTP 40|automated fetch|title only|lead only/i;
const readNotes = stateRules.flatMap((rule) => {
  const { summary, ...publicFields } = rule; // The summary may say plainly that a rule is unconfirmed.
  return JSON.stringify(publicFields).match(READ_NOTE) ? [rule.code] : [];
});
assert.deepStrictEqual(readNotes, [], "state rules must not carry research notes; see scripts/states/merge_research.py");
assert.deepStrictEqual(staleStates, [], `state rules checked more than ${STALE_DAYS} days ago: ${staleStates.join(", ")}`);
// Vercel serves /states from the states/ folder, so a states.html file would never be reached.
assert(!fs.existsSync("states.html"), "the map page is states/index.html, not states.html");
const statesMap = fs.readFileSync("states/index.html", "utf8");
for (const slug of STATE_SLUGS) {
  assert(fs.existsSync(`states/${slug}.html`), `states/${slug}.html exists`);
  assert(statesMap.includes(`href="/states/${slug}"`), `states/index.html links /states/${slug}`);
}

// The home page structured data must be valid JSON and must name the organization.
const home = fs.readFileSync("index.html", "utf8");
const homeData = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
const homeTypes = homeData["@graph"].map((node) => node["@type"]);
for (const type of ["Organization", "WebSite", "WebPage", "Service"]) {
  assert(homeTypes.includes(type), `index.html structured data is missing ${type}`);
}
assert(home.includes('property="og:image" content="https://www.fosterhealth.io/img/og-default.png"'));
assert(fs.existsSync("img/og-default.png"), "the social share image exists");

// The blog is rendered by api/ functions. A static blog.html or blog-post.html would take the
// address first and hide the articles from crawlers that do not run JavaScript.
assert(!fs.existsSync("blog.html"), "blog.html must not exist; /blog is served by api/blog.js");
assert(!fs.existsSync("blog-post.html"), "blog-post.html must not exist; articles are served by api/blog-post.js");

const vercel = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
const rewrites = Object.fromEntries(vercel.rewrites.map((rule) => [rule.source, rule.destination]));
assert.strictEqual(rewrites["/blog"], "/api/blog");
assert.strictEqual(rewrites["/blog/:slug"], "/api/blog-post?slug=:slug");
assert.strictEqual(rewrites["/sitemap.xml"], "/api/sitemap");
assert.strictEqual(rewrites["/rss.xml"], "/api/rss");
assert.strictEqual(rewrites["/llms.txt"], "/api/llms");
const sources = vercel.rewrites.map((rule) => rule.source);
assert(
  sources.findIndex((source) => source.endsWith("\\.md")) < sources.indexOf("/blog/:slug"),
  "the Markdown article rule must come before the HTML article rule"
);
for (const rule of vercel.rewrites) {
  if (rule.destination.startsWith("/api/")) {
    const file = `${rule.destination.split("?")[0].slice(1)}.js`;
    assert(fs.existsSync(file), `${rule.source} points at ${file}, which does not exist`);
  }
}

// Search engines still list addresses from earlier versions of the site. Each must reach a page.
const redirects = Object.fromEntries(vercel.redirects.map((rule) => [rule.source, rule]));
for (const [source, destination] of [
  ["/blog/pdpm-revenue-loss-snf", "/blog/how-much-revenue-are-snfs-leaving-on-the-table-under-pdpm-2026"],
  ["/blog/5-mds-documentation-gaps-causing-snf-revenue-loss-under-pdpm", "/blog/mds-documentation-gaps-snf-revenue-leakage"],
  [
    "/blog/why-mds-documentation-gaps-happen-in-skilled-nursing-facilities-under-pdpm-2026",
    "/blog/why-mds-documentation-gaps-happen",
  ],
  ["/blog/blog/:slug", "/blog/:slug"],
  ["/contact-us", "/#chat"],
]) {
  assert(redirects[source], `vercel.json has no redirect for ${source}`);
  assert.strictEqual(redirects[source].destination, destination);
}
// An old article link such as /blog-post?slug=/blog/name/ must reach the article, not the blog index.
const legacyRule = vercel.redirects.find((rule) => rule.source === "/blog-post" && rule.has);
assert.strictEqual(legacyRule.destination, "/blog/:slug");
const legacySlug = new RegExp(`^${legacyRule.has[0].value}$`);
for (const value of ["name-of-post", "/blog/name-of-post/", "/name-of-post/", "name-of-post/"]) {
  const match = legacySlug.exec(value);
  assert(match && match.groups.slug === "name-of-post", `legacy slug "${value}" is not recognised`);
}
assert(!legacySlug.test("/blog/a/b"), "a slug with an extra path part must not match");

const robots = fs.readFileSync("robots.txt", "utf8");
assert(robots.includes("Sitemap: https://www.fosterhealth.io/sitemap.xml"));
assert(/User-agent: \*\nAllow: \/\n/.test(robots), "robots.txt lets all crawlers read the site");
for (const bot of ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) {
  assert(robots.includes(`User-agent: ${bot}`), `robots.txt does not name ${bot}`);
}

// The browser scripts stay as the fallback when the server cannot reach Sanity.
const blog = fs.readFileSync("js/blog.js", "utf8");
assert(blog.includes('href="/blog/${encodeURIComponent('));
assert(!blog.includes('href="/blog-post?slug='));

const post = fs.readFileSync("js/blog-post.js", "utf8");
assert(post.includes('"@type": "Article"'));
assert(post.includes("window.location.pathname"));
console.log("SEO checks passed.");
