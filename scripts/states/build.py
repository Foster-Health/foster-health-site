"""Build the /states map page and one page per state.

Usage (from the site root):

    python3 -I scripts/states/build.py

Reads:
  data/states/rules.json        state Medicaid case-mix rules, with sources (hand-checked)
  data/pdpm-2027/providers.json CMS facility data used by the PDPM calculator
  data/pdpm-2027/pdpm.json      FY 2027 national rates and CMIs

Writes:
  states/index.html             served at /states
  states/<slug>.html            served at /states/<slug>

The pages are static HTML. Each page carries its own data in a JSON script tag, so the
pages work without a fetch and every fact is in the HTML for search engines.
"""

import datetime as dt
import html
import json
import os
import statistics

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SITE = "https://www.fosterhealth.io"
TODAY = dt.date.today()

NAMES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California",
    "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia",
    "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois",
    "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana",
    "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
    "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
    "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon",
    "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota",
    "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia",
    "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}

# Tile map: column, row. Eleven columns, eight rows.
GRID = (
    "AK 0 0|ME 10 0|WI 5 1|VT 9 1|NH 10 1|WA 0 2|ID 1 2|MT 2 2|ND 3 2|MN 4 2|IL 5 2|MI 6 2|"
    "NY 8 2|MA 9 2|OR 0 3|NV 1 3|WY 2 3|SD 3 3|IA 4 3|IN 5 3|OH 6 3|PA 7 3|NJ 8 3|CT 9 3|"
    "RI 10 3|CA 0 4|UT 1 4|CO 2 4|NE 3 4|MO 4 4|KY 5 4|WV 6 4|VA 7 4|MD 8 4|DE 9 4|AZ 1 5|"
    "NM 2 5|KS 3 5|AR 4 5|TN 5 5|NC 6 5|SC 7 5|DC 8 5|OK 3 6|LA 4 6|MS 5 6|AL 6 6|GA 7 6|"
    "HI 0 7|TX 3 7|FL 8 7"
)

STATUS = {
    "pdpm": "Medicaid uses PDPM",
    "transitioning": "Moving Medicaid to PDPM",
    "proposed": "PDPM proposed",
    "other_case_mix": "Own case-mix method",
    "no_case_mix": "No Medicaid case mix",
    "unknown": "Being checked",
}
STATUS_ORDER = ["pdpm", "transitioning", "proposed", "other_case_mix", "no_case_mix", "unknown"]


def slug(name):
    return name.lower().replace(" ", "-")


def esc(value):
    return html.escape(str(value), quote=True)


def load(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return json.load(handle)


# Keep in step with STALE_DAYS in js/states.js and the freshness test in test-seo.js.
STALE_DAYS = 90


def next_snapshot(rule):
    """Next date from month-day list such as ["01-01", "04-01"], or None."""
    days = rule.get("snapshot_md") or []
    best = None
    for year in (TODAY.year, TODAY.year + 1):
        for md in days:
            month, day = (int(part) for part in md.split("-"))
            date = dt.date(year, month, day)
            if date > TODAY and (best is None or date < best):
                best = date
    return best


def cms_stats(providers, pdpm):
    cols = {name: index for index, name in enumerate(providers["cols"])}
    rates = pdpm["fy27"]["rates"]
    labor = pdpm["fy27"]["ls"]
    cmi = pdpm["cmi"]
    nursing = {letter: value for _group, letter, value in cmi["nursing"]}

    def per_diem(row, code="KCQD1"):
        pt_ot, slp, nurse, nta = code[0], code[1], code[2], code[3]
        rate = rates["urban" if row[cols["u"]] else "rural"]
        total = (
            rate["pt"] * cmi["pt"][pt_ot] + rate["ot"] * cmi["ot"][pt_ot] + rate["slp"] * cmi["slp"][slp]
            + rate["nursing"] * nursing[nurse] + rate["nta"] * cmi["nta"][nta] + rate["non_case_mix"]
        )
        vbp = row[cols["v"]] if row[cols["v"]] > 0 else 1.0
        return total * (labor * row[cols["w"]] + 1 - labor) * vbp

    out = {}
    for code in NAMES:
        rows = [row for row in providers["rows"] if row[cols["s"]] == code]
        wage = [row[cols["w"]] for row in rows]
        vbp = [row[cols["v"]] if row[cols["v"]] > 0 else 1.0 for row in rows]
        urban = sum(1 for row in rows if row[cols["u"]])
        out[code] = {
            "n": len(rows),
            "urban": urban,
            "wi": round(statistics.median(wage), 4),
            "wiMin": round(min(wage), 4),
            "wiMax": round(max(wage), 4),
            "vbp": round(statistics.median(vbp), 4),
            "pd": round(statistics.median(per_diem(row) for row in rows), 2),
            "rates": "urban" if urban * 2 >= len(rows) else "rural",
        }
    return out


FONTS = """<link rel="icon" type="image/svg+xml" href="/img/favicon.svg">
  <link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&amp;family=IBM+Plex+Mono:wght@400;500&amp;family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/css/blog.css">
  <link rel="stylesheet" href="/css/states.css">"""

HEADER = """<header class="site wrap">
    <a class="logo" href="/" aria-label="Foster home">Foster<span class="dot">.</span></a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Open menu"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path class="nav-toggle-open" d="M3 7h18M3 12h18M3 17h18"/><path class="nav-toggle-close" d="M6 6l12 12M18 6L6 18"/></svg></button>
    <nav id="site-nav" aria-label="Primary">
      <a class="navlink nav-calc" href="/pdpm-rate-calculator"><i aria-hidden="true"></i>PDPM Calculator</a>
      <a class="navlink" href="/blog"><i aria-hidden="true"></i>Blog</a>
      <a class="navlink" href="/states" aria-current="page"><i aria-hidden="true"></i>Where we work</a>
      <a class="navlink" href="/#contact"><i aria-hidden="true"></i>Contact</a>
    </nav>
  </header>"""

FOOTER = """<footer>
    <div class="wrap">
      <div>© 2026 Foster Health Technologies, Inc.</div>
      <nav aria-label="Legal">
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/sms-terms">SMS Terms</a>
      </nav>
    </div>
  </footer>
  <script src="/js/site-nav.js" defer></script>"""


def head(title, description, path, ld):
    url = SITE + path
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(description)}">
  <link rel="canonical" href="{url}">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="{url}">
  <meta property="og:site_name" content="Foster Health">
  <meta property="og:image" content="{SITE}/img/og-default.png">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="{SITE}/img/og-default.png">
  <meta name="twitter:title" content="{esc(title)}">
  <meta name="twitter:description" content="{esc(description)}">
  {FONTS}
  <script type="application/ld+json">{json.dumps(ld, separators=(",", ":"))}</script>
</head>"""


def foster_checks(rule):
    status = rule["status"]
    name = NAMES[rule["code"]]
    medicare = "Every Medicare 5-day and IPA against the chart, before the ARD closes"
    paper = "Certifications and Triple Check before Medicare claims go out"
    if rule.get("foster_medicaid_check"):
        return [medicare, rule["foster_medicaid_check"], paper]
    if status in ("pdpm", "transitioning", "other_case_mix"):
        return [medicare, f"The MDS items {name} Medicaid scores, on the assessments that count", paper]
    if status == "proposed":
        return [medicare, paper, f"Ready for PDPM-based Medicaid when {name} switches"]
    return [medicare, paper, "Diagnosis queries to providers, answered by text or email"]


DEFAULT_CAPTURE = {
    "pdpm": ["See the rules below", "How much this moves the Medicaid rate depends on the groups and weights {name} uses."],
    "transitioning": ["See the rules below", "How much this moves the Medicaid rate depends on the groups and weights {name} uses."],
    "proposed": ["No change yet", "{name} Medicaid does not pay on PDPM yet."],
    "other_case_mix": ["See the rules below", "{name} Medicaid uses its own case-mix method."],
    "no_case_mix": ["No Medicaid change", "{name} Medicaid does not pay on the MDS."],
    "unknown": ["Being checked", "We are checking how {name} Medicaid scores the MDS."],
}


def medicaid_capture(rule):
    name = NAMES[rule["code"]]
    default = [part.format(name=name) for part in DEFAULT_CAPTURE[rule["status"]]]
    given = rule.get("medicaid_capture") or {}
    return {key: given.get(key) or default for key in ("dep", "iv", "rest")}


def page_data(rule, stats):
    snap = next_snapshot(rule)
    return {
        "code": rule["code"],
        "name": NAMES[rule["code"]],
        "slug": slug(NAMES[rule["code"]]),
        "status": rule["status"],
        "statusLabel": STATUS[rule["status"]],
        "summary": rule.get("summary") or "",
        "components": rule.get("components") or "",
        "snapshot": snap.isoformat() if snap else None,
        "md": rule.get("snapshot_md") or [],
        "checked": rule.get("checked_on"),
        "snapKind": rule.get("snapshot_kind") or ("none" if rule["status"] == "no_case_mix" else "unknown"),
        "snapNote": rule.get("snapshot_note") or "",
        "checks": foster_checks(rule),
        **stats[rule["code"]],
    }


def tile_html(item, col, row):
    return (
        f'<a class="tile s-{item["status"]}" href="/states/{item["slug"]}" data-code="{item["code"]}" '
        f'style="grid-column:{col + 1};grid-row:{row + 1}" aria-label="{esc(item["name"])}: {esc(item["statusLabel"])}">'
        f'<b>{item["code"]}</b><span class="tile-v"></span></a>'
    )


def fmt_date(iso):
    if not iso:
        return "—"
    date = dt.date.fromisoformat(iso)
    return date.strftime("%b %-d, %Y")


def build_index(items):
    by_code = {item["code"]: item for item in items}
    tiles = []
    for cell in GRID.split("|"):
        code, col, row = cell.split()
        tiles.append(tile_html(by_code[code], int(col), int(row)))
    options = "".join(
        f'<option value="{item["code"]}"{" selected" if item["code"] == "GA" else ""}>{esc(item["name"])}</option>'
        for item in sorted(items, key=lambda i: i["name"])
    )
    rows = "".join(
        f'<tr data-code="{item["code"]}"><td><a href="/states/{item["slug"]}">{esc(item["name"])}</a></td>'
        f'<td class="left"><span class="sdot s-{item["status"]}"></span>{esc(item["statusLabel"])}</td>'
        f'<td class="snap-cell" data-v="{item["snapshot"] or "9999"}">{fmt_date(item["snapshot"])}</td>'
        f'<td data-v="{item["n"]}">{item["n"]:,}</td><td data-v="{item["wi"]}">{item["wi"]:.4f}</td>'
        f'<td data-v="{item["pd"]}">${item["pd"]:,.0f}</td></tr>'
        for item in sorted(items, key=lambda i: i["name"])
    )
    legend = "".join(
        f'<li><span class="sdot s-{key}"></span>{esc(STATUS[key])} <span class="count">{sum(1 for i in items if i["status"] == key)}</span></li>'
        for key in STATUS_ORDER if any(i["status"] == key for i in items)
    )
    title = "Where Foster works: Medicaid case mix and PDPM by state"
    description = (
        "How each state pays skilled nursing facilities from the MDS: Medicaid case-mix method, the next "
        "date that moves the rate, and FY 2027 Medicare PDPM figures for every state, with sources."
    )
    ld = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": title,
        "url": SITE + "/states",
        "description": description,
        "publisher": {"@type": "Organization", "name": "Foster Health", "url": SITE + "/"},
        "hasPart": [{"@type": "WebPage", "name": i["name"], "url": f'{SITE}/states/{i["slug"]}'} for i in items],
    }
    data = json.dumps(items, separators=(",", ":"))
    return f"""{head(title, description, "/states", ld)}

<body>
  {HEADER}

  <main class="wrap states">
    <section class="st-hero">
      <p class="st-eyebrow">Where Foster works</p>
      <h1>Where we <em>work</em></h1>
      <p class="st-lede">Foster reviews the chart against every MDS for skilled nursing facilities in all 50 states and DC. Pick your state to see how Medicaid pays, the next date that locks in your rate, and what Foster checks for you there.</p>
    </section>

    <section class="st-controls" aria-label="Map controls">
      <div class="lenses" role="group" aria-label="Color the map by">
        <button type="button" data-lens="status" aria-pressed="true">How Medicaid pays</button>
        <button type="button" data-lens="snap" aria-pressed="false">Next rate date</button>
        <button type="button" data-lens="pd" aria-pressed="false">Medicare per day</button>
        <button type="button" data-lens="n" aria-pressed="false">SNFs</button>
      </div>
      <label class="pick">Your state
        <select id="state-pick">{options}</select>
      </label>
    </section>

    <section class="st-board">
      <div class="map-col">
        <div class="tilemap" id="tilemap">
          {"".join(tiles)}
        </div>
        <ul class="legend" id="legend">{legend}</ul>
      </div>
      <aside class="card" id="card" aria-live="polite">
        <p class="card-k" id="card-k">Selected state</p>
        <h2 id="card-name">Georgia</h2>
        <p class="card-status"><span class="sdot" id="card-dot"></span><span id="card-status"></span></p>
        <div class="snap" id="card-snap"></div>
        <p class="card-k card-k-sp">What Foster checks here</p>
        <ul class="checks" id="card-checks"></ul>
        <dl class="mini">
          <div><dt>SNFs</dt><dd id="card-n"></dd></div>
          <div><dt>Wage index</dt><dd id="card-wi"></dd></div>
          <div><dt>KCQD1, day 4</dt><dd id="card-pd"></dd></div>
        </dl>
        <a class="card-btn" id="card-open" href="/states/georgia">Open the Georgia brief</a>
        <a class="card-link" id="card-talk" href="/#contact">See what Foster finds in your Georgia charts</a>
      </aside>
    </section>

    <section class="st-table" aria-labelledby="table-h">
      <div class="panel-head">
        <h2 id="table-h">Every state</h2>
        <p>Medicare figures are FY 2027 at the median facility. Click a column to sort.</p>
      </div>
      <div class="table-wrap">
        <table class="data" id="state-table">
          <thead><tr>
            <th scope="col"><button type="button" data-sort="0">State</button></th>
            <th scope="col" class="left"><button type="button" data-sort="1">How Medicaid pays</button></th>
            <th scope="col"><button type="button" data-sort="2">Next rate date</button></th>
            <th scope="col"><button type="button" data-sort="3">SNFs</button></th>
            <th scope="col"><button type="button" data-sort="4">Wage index</button></th>
            <th scope="col"><button type="button" data-sort="5">KCQD1, day 4</button></th>
          </tr></thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
    </section>

    <section class="calc-cta">
      <div>
        <p class="st-eyebrow">Every state, one review</p>
        <h2>Foster reads the chart before the MDS closes.</h2>
        <p>Medicare Part A in every state, and Medicaid case mix where your state pays on the MDS. Your team sees the dollars the documentation supports, with the evidence.</p>
      </div>
      <a class="calc-cta-btn" href="/#contact">Talk to Foster</a>
    </section>

    <p class="st-fine">Medicaid rules come from each state's plan, code and bulletins, linked on every state page. Medicare figures: CMS FY 2027 SNF PPS final rule as corrected, FY 2027 wage index and SNF VBP, CMS Provider Information. Built {TODAY.isoformat()}.</p>
  </main>

  {FOOTER}
  <script id="states-data" type="application/json">{data}</script>
  <script src="/js/states.js" defer></script>
</body>
</html>
"""


SNAP_TEXT = {
    "picture": "The MDS on file that day sets the Medicaid rate.",
    "quarter_end": "Assessments with an ARD in the quarter that ends that day set a later Medicaid rate.",
}


def snap_text(item):
    kind = item["snapKind"]
    if item["snapshot"]:
        return SNAP_TEXT.get(kind, "") + (" " + item["snapNote"] if item["snapNote"] else "")
    if kind == "per_resident":
        return "No single date. Each new assessment changes that resident's Medicaid rate when it takes effect."
    if kind == "none":
        return "None. The Medicaid rate here does not move with the MDS."
    return "Date not confirmed yet."


def snap_block(item):
    if item["snapshot"]:
        return (
            '<p class="snap-days"><span id="snap-days">—</span> <span class="snap-unit">days</span></p>'
            f'<p class="snap-date"><span id="snap-when">{fmt_date(item["snapshot"])}</span>. {esc(snap_text(item))}</p>'
        )
    return f'<p class="snap-none">{esc(snap_text(item))}</p>'


def li(items):
    return "".join(f"<li>{esc(item)}</li>" for item in items)


def build_state(item, rule, pdpm):
    name = item["name"]
    sources = rule.get("sources") or []
    source_html = "".join(
        f'<li><a href="{esc(s["url"])}" rel="noopener">{esc(s["title"])}</a>'
        + (f' <span class="muted">· {esc(s["doc_date"])}</span>' if s.get("doc_date") else "")
        + "</li>"
        for s in sources
    ) or "<li>Sources are being added.</li>"
    timeline = "".join(
        f'<li><span class="t-date">{esc(k["date"])}</span><span>{esc(k["event"])}</span></li>'
        for k in rule.get("key_dates") or []
    )
    points = rule.get("mds_nurse_points") or []
    facts = [
        ("Which MDS counts", rule.get("assessments_counted")),
        ("Snapshot", rule.get("picture_dates")),
        ("Late or missing MDS", rule.get("missing_assessment_rule")),
        ("Rate changes", rule.get("rate_update_frequency")),
        ("Case-mix average", rule.get("cmi_basis")),
        ("State MDS reviews", rule.get("mds_audits")),
    ]
    fact_html = "".join(
        f'<div class="rule"><dt>{esc(k)}</dt><dd>{esc(v)}</dd></div>' for k, v in facts if v
    )
    fact_html = (
        f'<dl class="rule-grid">{fact_html}</dl>'
        if fact_html
        else '<p class="muted">We are checking this state\'s rules now.</p>'
    )
    checked = rule.get("checked_on")
    snap_html = snap_block(item)
    title = f"{name} Medicaid case mix and PDPM — Foster Health"
    description = (
        f"How {name} pays skilled nursing facilities from the MDS: {item['statusLabel'].lower()}, the next date that moves the rate, "
        f"what MDS nurses must know, and FY 2027 Medicare PDPM figures for {item['n']} {name} SNFs."
    )
    path = f"/states/{item['slug']}"
    ld = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "WebPage", "name": title, "url": SITE + path, "description": description,
             **({"dateModified": checked} if checked else {})},
            {"@type": "BreadcrumbList", "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Where we work", "item": SITE + "/states"},
                {"@type": "ListItem", "position": 2, "name": name, "item": SITE + path},
            ]},
        ],
    }
    page = {**item, "mcaid": medicaid_capture(rule)}
    return f"""{head(title, description, path, ld)}

<body>
  {HEADER}

  <main class="wrap states state-page">
    <p class="crumbs"><a href="/states">Where we work</a> <span aria-hidden="true">/</span> {esc(name)}</p>

    <section class="sp-hero">
      <div>
        <p class="chip s-{item['status']}"><span class="sdot s-{item['status']}"></span>{esc(item['statusLabel'])}</p>
        <h1>{esc(name)}</h1>
        <p class="st-lede stale-hide">{esc(item['summary']) or 'Foster works with skilled nursing facilities in ' + esc(name) + '. We are checking the state Medicaid rules for this page.'}</p>
      </div>
      <p class="checked">{'Checked ' + esc(fmt_date(checked)) if checked else 'Not checked yet'} · <a href="#sources">{len(sources)} source{'s' if len(sources) != 1 else ''}</a></p>
    </section>

    <p class="stale-note" id="stale-note" hidden>We are re-checking {esc(name)}'s Medicaid rules. We last checked them on {esc(fmt_date(checked)) if checked else 'an unknown date'}, more than {STALE_DAYS} days ago, so we hide the rule details until we confirm them with the state's documents.</p>

    <section class="snap-band" aria-labelledby="snap-h">
      <div class="stale-hide">
        <p class="st-eyebrow" id="snap-h">Next date that moves your Medicaid rate</p>
        {snap_html}
      </div>
      <div>
        <p class="st-eyebrow">What Foster checks in {esc(name)}</p>
        <ul class="checks">{li(item['checks'])}</ul>
        <a class="calc-cta-btn" href="/#contact">See what Foster finds in your charts</a>
      </div>
    </section>

    <section class="calc-facts sp-facts" aria-label="{esc(name)} CMS figures">
      <div class="fact"><span class="fact-k">SNFs</span><span class="fact-v">{item['n']:,}</span><span class="fact-s">{item['urban']:,} urban · {item['n'] - item['urban']:,} rural</span></div>
      <div class="fact"><span class="fact-k">FY 2027 wage index</span><span class="fact-v">{item['wi']:.4f}</span><span class="fact-s">Median. Range {item['wiMin']:.4f}–{item['wiMax']:.4f}</span></div>
      <div class="fact"><span class="fact-k">FY 2027 VBP</span><span class="fact-v">{item['vbp']:.4f}</span><span class="fact-s">Median multiplier</span></div>
      <div class="fact fact-strong"><span class="fact-k">KCQD1, day 4</span><span class="fact-v">${item['pd']:,.0f}</span><span class="fact-s"><a href="/pdpm-rate-calculator">Your building in the calculator</a></span></div>
    </section>

    <section class="worth" aria-labelledby="worth-h">
      <h2 id="worth-h">What one capture is worth in {esc(name)}</h2>
      <p class="sub">Pick a finding the MDS can miss. Medicare dollars use FY 2027 {item['rates']} rates at {esc(name)}'s median wage index and VBP.</p>
      <div class="picks" role="group" aria-label="Pick a capture">
        <button type="button" data-pick="dep" aria-pressed="true">Depression (PHQ 10+)</button>
        <button type="button" data-pick="iv" aria-pressed="false">IV medication</button>
        <button type="button" data-pick="rest" aria-pressed="false">Restorative nursing, 2+ programs</button>
      </div>
      <div class="worth-row">
        <div class="worth-box"><p class="worth-k">Medicare, per day</p><p class="worth-v" id="w-day">—</p><p class="worth-s" id="w-day-s"></p></div>
        <div class="worth-box"><p class="worth-k">Medicare, 30-day stay</p><p class="worth-v" id="w-stay">—</p><p class="worth-s" id="w-stay-s"></p></div>
        <div class="worth-box worth-mcaid stale-hide"><p class="worth-k">{esc(name)} Medicaid</p><p class="worth-m" id="w-mcaid">—</p><p class="worth-s" id="w-mcaid-s"></p></div>
      </div>
      <p class="worth-how" id="w-how"></p>
    </section>

    <section class="rules stale-hide" aria-labelledby="rules-h">
      <h2 id="rules-h">How {esc(name)} turns the MDS into a Medicaid rate</h2>
      {fact_html}
      {'<h3>What the MDS nurse must know</h3><ol class="points">' + li(points) + '</ol>' if points else ''}
      {'<h3>Timeline</h3><ol class="timeline">' + timeline + '</ol>' if timeline else ''}
    </section>

    <section class="sp-bottom">
      <div id="sources">
        <h2>Sources</h2>
        <ul class="sources">{source_html}</ul>
      </div>
      <div class="sp-talk">
        <h2>Foster in {esc(name)}</h2>
        <p>Foster reviews every Medicare MDS against the chart{', and the Medicaid items ' + esc(name) + ' scores,' if item['status'] in ('pdpm', 'transitioning', 'other_case_mix') else ''} and sends your team the changes the documentation supports.</p>
        <a class="calc-cta-btn" href="/#contact">Talk to Foster about your {esc(name)} buildings</a>
      </div>
    </section>

    <p class="st-fine">Estimates for planning. Check the state's documents before you use a rule for billing. Medicare figures: CMS FY 2027 SNF PPS final rule as corrected, FY 2027 wage index and SNF VBP. <a href="/states">All states</a>.</p>
  </main>

  {FOOTER}
  <script id="state-data" type="application/json">{json.dumps({**page, "rates": pdpm["fy27"]["rates"][item["rates"]], "ls": pdpm["fy27"]["ls"]}, separators=(",", ":"))}</script>
  <script src="/js/states.js" defer></script>
</body>
</html>
"""


def main():
    rules = {rule["code"]: rule for rule in load("data/states/rules.json")}
    providers = load("data/pdpm-2027/providers.json")
    pdpm = load("data/pdpm-2027/pdpm.json")
    stats = cms_stats(providers, pdpm)
    items = []
    for code in NAMES:
        rule = rules.get(code) or {"code": code, "status": "unknown"}
        rule.setdefault("code", code)
        if rule.get("status") not in STATUS:
            rule["status"] = "unknown"
        rules[code] = rule
        item = page_data(rule, stats)
        item["snapText"] = snap_text(item)
        items.append(item)
    os.makedirs(os.path.join(ROOT, "states"), exist_ok=True)
    with open(os.path.join(ROOT, "states", "index.html"), "w", encoding="utf-8") as handle:
        handle.write(build_index(items))
    os.makedirs(os.path.join(ROOT, "states"), exist_ok=True)
    for item in items:
        with open(os.path.join(ROOT, "states", item["slug"] + ".html"), "w", encoding="utf-8") as handle:
            html = build_state(item, rules[item["code"]], pdpm)
            handle.write("\n".join(line.rstrip() for line in html.split("\n")))
    pages = ",\n".join(
        f'  {{ code: "{item["code"]}", name: {json.dumps(item["name"])}, slug: "{item["slug"]}" }}' for item in items
    )
    with open(os.path.join(ROOT, "lib", "state-pages.js"), "w", encoding="utf-8") as handle:
        handle.write(
            "// Generated by scripts/states/build.py. The sitemap lists one page for each slug,\n"
            "// and scripts/states/watch.js names each state in its reports.\n\n"
            f"const STATE_PAGES = [\n{pages},\n];\n\n"
            "const STATE_SLUGS = STATE_PAGES.map((page) => page.slug);\n\n"
            "module.exports = { STATE_PAGES, STATE_SLUGS };\n"
        )
    print(f"wrote states/index.html, {len(items)} state pages and lib/state-pages.js")


if __name__ == "__main__":
    main()
