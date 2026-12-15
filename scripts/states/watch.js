#!/usr/bin/env node
// Weekly watcher for the /states pages. It reads every source in data/states/rules.json,
// compares each one with the copy saved by the last run, and reports:
//   - a source that changed, with the changed lines for web pages;
//   - a source that stopped working (moved, removed, or now blocks automated reads);
//   - a key date in the state's timeline that has passed since the state was last checked;
//   - a state whose rules are close to the 90-day limit, after which the pages hide them.
// It opens or updates one GitHub issue per state and sends one summary email.
//
//   node scripts/states/watch.js --state-dir <folder> [--dry-run] [--today YYYY-MM-DD]
//
// The saved copies live in <folder> (the states-watch-data branch in GitHub Actions).
// Environment: GITHUB_TOKEN, GITHUB_REPOSITORY, STATES_WATCH_ASSIGNEE for issues;
// RESEND_API_KEY and STATES_WATCH_TO for the email. Missing values turn that output off.

"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const STALE_DAYS = 90; // Same limit as the pages (js/states.js) and test-seo.js.
const WARN_DAYS = 75;
const FETCH_TIMEOUT_MS = 30000;
const CONCURRENCY = 6;
const MAX_TEXT = 400000;
const USER_AGENT = "FosterHealthStatesWatch/1.0 (+https://www.fosterhealth.io/states)";
const SENDER_EMAIL = "followup@notify.fosterhealth.io";
const LABEL = "states-watch";

// Lines that change on many pages without any change to the rules.
const NOISE = /(©|copyright|all rights reserved|last (updated|modified|reviewed)|page (updated|reviewed)|\b\d{1,2}:\d{2}\b|visitors?|cookie|skip to (main )?content)/i;
// Text that a bot-check page shows in place of the real document.
const BOT_PAGE = /(just a moment\.\.\.|verify you are (a )?human|captcha|access denied|request unsuccessful|incapsula|enable javascript and cookies|attention required)/i;

const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");
const daysBetween = (fromIso, toIso) =>
  Math.round((Date.parse(toIso + "T00:00:00Z") - Date.parse(fromIso + "T00:00:00Z")) / 86400000);
const isIsoDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

function decodeEntities(text) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", sect: "§" };
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] ?? match);
}

// Reduce an HTML page to its readable lines, without scripts, menus, headers and footers.
function normalizeHtml(html) {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/td|\/th|\/section|\/article|\/dd|\/dt)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 2)
    .join("\n")
    .slice(0, MAX_TEXT);
}

// Some state servers build each PDF on download, which stamps new dates and file IDs into it.
// Leave those out so only a change to the document itself counts.
function pdfFingerprint(buffer) {
  return buffer
    .toString("latin1")
    .replace(/\(D:\d{4,14}[^)]*\)/g, "(D:)")
    .replace(/\/ID\s*\[[^\]]*\]/g, "/ID[]");
}

// The lines that matter for a page: noise lines removed, so the hash only moves for real edits.
const meaningful = (text) => text.split("\n").filter((line) => !NOISE.test(line));

function lineDiff(oldText, newText, limit = 12) {
  const before = meaningful(oldText || "");
  const after = meaningful(newText || "");
  const oldSet = new Set(before);
  const newSet = new Set(after);
  return {
    added: after.filter((line) => !oldSet.has(line)).slice(0, limit),
    removed: before.filter((line) => !newSet.has(line)).slice(0, limit),
    addedCount: after.filter((line) => !oldSet.has(line)).length,
    removedCount: before.filter((line) => !newSet.has(line)).length,
  };
}

// What happened to one source between the last run and this one.
function compareSource(previous, current) {
  if (!previous) {
    // First time this source is seen: save a copy. Report it only if it cannot be read at all.
    return current.status === "ok" ? null : { type: current.status, detail: current.detail };
  }
  if (current.status === "ok") {
    if (previous.status !== "ok" && !previous.hash) return null;
    if (previous.hash && previous.hash !== current.hash) return { type: "changed" };
    if (previous.status !== "ok") return { type: "recovered" };
    return null;
  }
  if (previous.status === "ok") return { type: current.status, detail: current.detail };
  return null; // Still not readable: it was reported when it stopped working.
}

// Timeline dates that have passed since the state was last checked, and states near the limit.
function dateEvents(rule, today) {
  const events = [];
  const checked = rule.checked_on;
  for (const item of rule.key_dates || []) {
    if (!isIsoDate(item.date)) continue;
    if (item.date <= today && (!isIsoDate(checked) || item.date > checked)) {
      events.push({ type: "key_date", date: item.date, text: item.event });
    }
  }
  if (!isIsoDate(checked)) {
    events.push({ type: "stale", age: null });
  } else {
    const age = daysBetween(checked, today);
    if (age > STALE_DAYS) events.push({ type: "stale", age });
    else if (age >= WARN_DAYS) events.push({ type: "due", age });
  }
  return events;
}

async function fetchSource(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/pdf,*/*;q=0.8" },
    });
    const type = response.headers.get("content-type") || "";
    const body = Buffer.from(await response.arrayBuffer());
    if (response.status === 404 || response.status === 410) {
      return { status: "broken", detail: `HTTP ${response.status}` };
    }
    if (!response.ok) return { status: "blocked", detail: `HTTP ${response.status}` };
    const isPdf = type.includes("pdf") || body.subarray(0, 5).toString() === "%PDF-";
    if (isPdf) return { status: "ok", kind: "pdf", hash: sha(pdfFingerprint(body)), size: body.length };
    const text = normalizeHtml(body.toString("utf8"));
    if (BOT_PAGE.test(text.slice(0, 3000)) && text.length < 6000) {
      return { status: "blocked", detail: "bot check page" };
    }
    return { status: "ok", kind: "html", hash: sha(meaningful(text).join("\n")), size: body.length, text };
  } catch (error) {
    return { status: "blocked", detail: error.name === "AbortError" ? "timed out" : error.message };
  } finally {
    clearTimeout(timer);
  }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await worker(items[index]);
      }
    })
  );
  return results;
}

function describe(event) {
  switch (event.type) {
    case "changed": {
      if (event.kind === "pdf") return `The file changed (${event.oldSize ?? "?"} → ${event.size} bytes). Read it again.`;
      const diff = event.diff;
      const lines = [`${diff.addedCount} line(s) added, ${diff.removedCount} removed.`];
      for (const line of diff.added) lines.push(`+ ${line}`);
      for (const line of diff.removed) lines.push(`- ${line}`);
      return lines.join("\n");
    }
    case "broken":
      return `The address no longer works (${event.detail}). Find where the document moved.`;
    case "blocked":
      return `The watcher cannot read this source (${event.detail}). Read it by hand.`;
    case "recovered":
      return "The source can be read again. Check it once for changes.";
    case "key_date":
      return `${event.date}: ${event.text}. This date has passed since the last check. Confirm that it happened as planned.`;
    case "stale":
      return event.age === null
        ? "This state has no checked date. The pages show it as being re-checked."
        : `Checked ${event.age} days ago. The pages now hide the rules until the state is checked again.`;
    case "due":
      return `Checked ${event.age} days ago. The pages hide the rules after ${STALE_DAYS} days.`;
    default:
      return event.type;
  }
}

const MANUAL = "sources to read by hand";

function issueBody(state, events, runUrl) {
  const lines = state.manual
    ? ["The watcher cannot read these sources: the site blocks automated reads or does not answer. Read each one by hand at least once a quarter, and note any change in `data/states/rules.json`.", ""]
    : [`Weekly states watch for **${state.name}** (https://www.fosterhealth.io/states/${state.slug}).`, ""];
  for (const event of events) {
    const states = event.states ? ` (${event.states.join(", ")})` : "";
    lines.push(event.url ? `### ${event.title || event.url}${states}\n${event.url}` : `### ${event.heading}`);
    lines.push("```", describe(event), "```", "");
  }
  lines.push(
    "When the rules are confirmed, update `data/states/rules.json` (the facts and `checked_on`), run `python3 -I scripts/states/build.py`, and open a pull request. Close this issue when it is live."
  );
  if (runUrl) lines.push("", `Run: ${runUrl}`);
  return lines.join("\n");
}

async function github(method, url, body) {
  const response = await fetch(`https://api.github.com${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": USER_AGENT,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`GitHub ${method} ${url}: ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}

async function reportIssues(byState, runUrl) {
  const repo = process.env.GITHUB_REPOSITORY;
  const assignee = process.env.STATES_WATCH_ASSIGNEE;
  const open = await github("GET", `/repos/${repo}/issues?state=open&labels=${LABEL}&per_page=100`);
  const links = [];
  for (const { state, events } of byState) {
    const title = state.manual ? `States watch: ${MANUAL}` : `States watch: ${state.name}`;
    const body = issueBody(state, events, runUrl);
    const existing = open.find((issue) => issue.title === title);
    if (existing) {
      await github("POST", `/repos/${repo}/issues/${existing.number}/comments`, { body });
      links.push({ name: state.name, url: existing.html_url });
    } else {
      const issue = await github("POST", `/repos/${repo}/issues`, {
        title,
        body,
        labels: [LABEL],
        ...(assignee ? { assignees: [assignee] } : {}),
      });
      links.push({ name: state.name, url: issue.html_url });
    }
  }
  return links;
}

async function sendEmail(byState, links, runUrl, today) {
  const escape = (value) => String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const linkFor = (name) => links.find((link) => link.name === name)?.url;
  const items = byState
    .map(({ state, events }) => {
      const kinds = [...new Set(events.map((event) => event.label))].join(", ");
      const href = linkFor(state.name) || (state.slug ? `https://www.fosterhealth.io/states/${state.slug}` : runUrl);
      return `<li><a href="${escape(href)}">${escape(state.name)}</a>: ${escape(kinds)}</li>`;
    })
    .join("");
  const html = `<p>The weekly states watch on ${escape(today)} found ${byState.length} thing(s) to check:</p><ul>${items}</ul><p>Each link opens the GitHub issue with the details. The /states pages hide a state's rules ${STALE_DAYS} days after its last check.</p>${runUrl ? `<p><a href="${escape(runUrl)}">Watcher run</a></p>` : ""}`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `Foster states watch <${SENDER_EMAIL}>`,
      to: process.env.STATES_WATCH_TO.split(",").map((value) => value.trim()).filter(Boolean),
      subject: `States watch: ${byState.length} item(s) to check`,
      html,
    }),
  });
  if (!response.ok) throw new Error(`Resend: ${response.status} ${await response.text()}`);
}

const LABELS = {
  changed: "source changed",
  broken: "source moved or removed",
  blocked: "source not readable",
  recovered: "source readable again",
  key_date: "key date passed",
  stale: "rules hidden (over 90 days)",
  due: "check due soon",
};

async function main(argv) {
  const args = { dryRun: argv.includes("--dry-run") };
  const flag = (name) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const stateDir = path.resolve(flag("--state-dir") || path.join(ROOT, ".states-watch"));
  const today = flag("--today") || new Date().toISOString().slice(0, 10);
  const rules = JSON.parse(fs.readFileSync(path.join(ROOT, "data/states/rules.json"), "utf8"));
  const { STATE_PAGES } = require(path.join(ROOT, "lib/state-pages"));
  const pageByCode = Object.fromEntries(STATE_PAGES.map((page) => [page.code, page]));

  const indexFile = path.join(stateDir, "index.json");
  const textDir = path.join(stateDir, "texts");
  fs.mkdirSync(textDir, { recursive: true });
  const saved = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, "utf8")) : {};
  const firstRun = Object.keys(saved).length === 0;

  const sources = new Map();
  for (const rule of rules) {
    for (const source of rule.sources || []) {
      if (!/^https?:\/\//.test(source.url || "")) continue;
      if (!sources.has(source.url)) sources.set(source.url, { url: source.url, title: source.title, codes: [] });
      sources.get(source.url).codes.push(rule.code);
    }
  }
  const list = [...sources.values()];
  console.log(`Reading ${list.length} sources for ${rules.length} states${firstRun ? " (first run: saving copies only)" : ""}.`);

  const results = await mapLimit(list, CONCURRENCY, async (source) => ({ source, current: await fetchSource(source.url) }));
  const eventsByCode = {};
  const add = (code, event) => (eventsByCode[code] = eventsByCode[code] || []).push({ ...event, label: LABELS[event.type] });
  const index = {};
  const counts = { ok: 0, blocked: 0, broken: 0, changed: 0 };

  for (const { source, current } of results) {
    const key = sha(source.url).slice(0, 20);
    const previous = saved[source.url];
    counts[current.status] += 1;
    const change = compareSource(previous, current);
    if (change) {
      const event = { ...change, url: source.url, title: source.title, kind: current.kind, size: current.size, oldSize: previous?.size };
      if (change.type === "changed") {
        counts.changed += 1;
        if (current.kind === "html") {
          const oldFile = path.join(textDir, `${key}.txt`);
          event.diff = lineDiff(fs.existsSync(oldFile) ? fs.readFileSync(oldFile, "utf8") : "", current.text);
        }
      }
      for (const code of source.codes) add(code, event);
    }
    if (current.status === "ok" && current.kind === "html") fs.writeFileSync(path.join(textDir, `${key}.txt`), current.text);
    index[source.url] =
      current.status === "ok"
        ? { status: "ok", kind: current.kind, hash: current.hash, size: current.size, checked: today }
        : { ...(previous || {}), status: current.status, detail: current.detail, checked: today };
  }

  for (const rule of rules) {
    for (const event of dateEvents(rule, today)) {
      const heading = event.type === "key_date" ? `Key date ${event.date}` : event.type === "due" ? "Check due soon" : "Rules hidden on the pages";
      add(rule.code, { ...event, heading });
    }
  }

  // Report each key date and each stale warning once: remember what was already sent.
  const sentFile = path.join(stateDir, "sent.json");
  const sent = fs.existsSync(sentFile) ? JSON.parse(fs.readFileSync(sentFile, "utf8")) : {};
  const byState = [];
  for (const rule of rules) {
    const events = (eventsByCode[rule.code] || []).filter((event) => {
      if (!["key_date", "due", "stale"].includes(event.type)) return true;
      const id = `${rule.code}|${event.type}|${event.date || rule.checked_on || "none"}`;
      if (sent[id]) return false;
      if (!args.dryRun) sent[id] = today;
      return true;
    });
    const page = pageByCode[rule.code] || { name: rule.code, slug: "" };
    if (events.length) byState.push({ state: { code: rule.code, name: page.name, slug: page.slug }, events });
  }

  // Sources that cannot be read go to one standing issue, not one issue per state.
  const manual = new Map();
  for (const entry of byState) {
    for (const event of entry.events.filter((item) => item.type === "blocked")) {
      if (!manual.has(event.url)) manual.set(event.url, { ...event, states: [] });
      manual.get(event.url).states.push(entry.state.name);
    }
    entry.events = entry.events.filter((item) => item.type !== "blocked");
  }
  for (let i = byState.length - 1; i >= 0; i--) if (!byState[i].events.length) byState.splice(i, 1);
  if (manual.size) byState.push({ state: { code: "", name: MANUAL, slug: "", manual: true }, events: [...manual.values()] });

  const summary = [
    `States watch ${today}: ${list.length} sources, ${counts.ok} read, ${counts.blocked} not readable, ${counts.broken} moved or removed, ${counts.changed} changed.`,
    byState.length ? `States to check: ${byState.map(({ state, events }) => `${state.name} (${[...new Set(events.map((e) => e.label))].join(", ")})`).join("; ")}.` : "Nothing to check.",
  ].join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.replace(/\n/g, "\n\n") + "\n");

  const runUrl = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : "";
  if (args.dryRun) {
    for (const { state, events } of byState) console.log(`\n${issueBody(state, events, runUrl)}`);
  } else {
    let links = [];
    if (byState.length && process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY) links = await reportIssues(byState, runUrl);
    if (byState.length && process.env.RESEND_API_KEY && process.env.STATES_WATCH_TO) await sendEmail(byState, links, runUrl, today);
    fs.writeFileSync(indexFile, JSON.stringify(index, null, 1) + "\n");
    fs.writeFileSync(sentFile, JSON.stringify(sent, null, 1) + "\n");
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { normalizeHtml, pdfFingerprint, lineDiff, compareSource, dateEvents, describe, STALE_DAYS };
