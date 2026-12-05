// FY 2027 PDPM rate calculator. Data: /data/pdpm-2027/*.json, built from public CMS files.
(function () {
  "use strict";
  const DATA = "/data/pdpm-2027/";
  // A standalone copy (for review outside the site) embeds the data in window.PDPM_DATA.
  const load = (name) => window.PDPM_DATA && window.PDPM_DATA[name]
    ? Promise.resolve(window.PDPM_DATA[name])
    : fetch(DATA + name + ".json").then((r) => r.json());
  const $ = (id) => document.getElementById(id);
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const money = (n) => usd.format(n);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const title = (s) => String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Llc|Inc|Snf|Rehab)\b/g, (m) => m === "Llc" ? "LLC" : m === "Snf" ? "SNF" : m);

  let P = null, PROV = [], GPCI = null, PARTB = null, AREAS = [];
  const state = { prov: null, hipps: "KCQD1", from: 1, to: 30 };

  // ---------- math ----------
  const therapyFactor = (d) => (d <= 20 ? 1 : 1 - 0.02 * Math.ceil((d - 20) / 7));
  const ntaFactor = (d) => (d <= 3 ? 3 : 1);
  const NURS = () => Object.fromEntries(P.cmi.nursing.map(([g, l, c]) => [l, { g, c }]));

  function parseHipps(raw) {
    const h = String(raw || "").trim().toUpperCase();
    if (!/^[A-P][A-L][A-Y][A-F][0-9A-Z]?$/.test(h)) return null;
    const n = NURS()[h[2]];
    return { h, pt: h[0], slp: h[1], nurs: h[2], nursGroup: n.g, nursCmi: n.c, nta: h[3] };
  }

  function factors(fy) {
    const p = state.prov;
    const yr = P[fy];
    const area = p ? (p.u ? "urban" : "rural") : "urban";
    const wi = p ? (fy === "fy27" ? p.w : p.w6) : 1;
    const vbp = fy === "fy27" && p && p.v > 0 ? p.v : 1;
    return { R: yr.rates[area], ls: yr.ls, wi, vbp, area, mult: (yr.ls * wi + 1 - yr.ls) * vbp, wageOnly: yr.ls * wi + 1 - yr.ls };
  }

  function day(hp, d, f) {
    const m = f.mult, C = P.cmi;
    const pt = f.R.pt * C.pt[hp.pt] * therapyFactor(d) * m;
    const ot = f.R.ot * C.ot[hp.pt] * therapyFactor(d) * m;
    const slp = f.R.slp * C.slp[hp.slp] * m;
    const nurs = f.R.nursing * hp.nursCmi * m;
    const nta = f.R.nta * C.nta[hp.nta] * ntaFactor(d) * m;
    const ncm = f.R.non_case_mix * m;
    return { d, pt, ot, slp, nurs, nta, ncm, total: pt + ot + slp + nurs + nta + ncm };
  }

  // ---------- render ----------
  function render() {
    const hp = parseHipps(state.hipps);
    const hn = $("hipps-note"), hi = $("hipps-input");
    if (!hp) return;
    hi.removeAttribute("aria-invalid");
    hn.className = "field-note";
    hn.textContent = `PT/OT T${hp.pt} · SLP S${hp.slp} · Nursing ${hp.nursGroup} · NTA N${hp.nta}`;

    const f = factors("fy27");
    const p = state.prov;
    $("f-wi").textContent = f.wi.toFixed(4);
    $("f-wi-s").textContent = p ? (p.cap ? `5% cap applied (table value ${p.wr.toFixed(4)})` : AREAS[p.cbn]) : "National (no facility picked)";
    $("f-vbp").textContent = f.vbp.toFixed(4);
    $("f-vbp-s").textContent = !p ? "Pick a facility" : p.v > 0 ? (p.v >= 1 ? "FY 2027 bonus" : "FY 2027 reduction") : "No FY 2027 VBP result";
    $("f-area").textContent = f.area === "urban" ? "Urban" : "Rural";
    $("f-area-s").textContent = p ? `${title(p.y)}, ${p.s} ${p.z}` : "—";

    let from = Math.max(1, Math.min(100, state.from | 0 || 1));
    let to = Math.max(from, Math.min(100, state.to | 0 || from));
    const days = [];
    for (let d = from; d <= to; d++) days.push(day(hp, d, f));
    const sum = (k) => days.reduce((a, r) => a + r[k], 0);
    const total = sum("total");
    $("f-avg").textContent = money(total / days.length);
    $("f-avg-s").textContent = `Days ${from} to ${to}`;
    $("f-total").textContent = usd0.format(total);
    $("f-total-s").textContent = `${days.length} day${days.length === 1 ? "" : "s"}`;

    $("stay-table").tBodies[0].innerHTML = days.map((r) =>
      `<tr><td>${r.d}</td><td>${money(r.pt)}</td><td>${money(r.ot)}</td><td>${money(r.slp)}</td><td>${money(r.nurs)}</td><td>${money(r.nta)}</td><td>${money(r.ncm)}</td><td class="total">${money(r.total)}</td></tr>`).join("");
    $("stay-table").tFoot.innerHTML = `<tr><td>Total</td>${["pt", "ot", "slp", "nurs", "nta", "ncm", "total"].map((k) => `<td>${money(sum(k))}</td>`).join("")}</tr>`;
    chart(days);
    renderGroups(f);
    renderYoy(hp);
    renderPartB();
    syncUrl();
  }

  function chart(days) {
    const el = $("stay-chart");
    const W = 1000, H = 150, pad = 22, max = Math.max(...days.map((r) => r.total));
    const bw = (W - 40) / days.length;
    let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img">`;
    days.forEach((r, i) => {
      const h = Math.max(2, (r.total / max) * (H - pad - 8));
      s += `<rect class="bar${r.d > 3 ? " dim" : ""}" x="${40 + i * bw + bw * 0.12}" y="${H - pad - h}" width="${bw * 0.76}" height="${h}"><title>Day ${r.d}: ${money(r.total)}</title></rect>`;
    });
    s += `<text x="0" y="12">${usd0.format(max)}</text><text x="40" y="${H - 6}">Day ${days[0].d}</text><text x="${W}" y="${H - 6}" text-anchor="end">Day ${days[days.length - 1].d}</text></svg>`;
    el.innerHTML = s;
  }

  function renderGroups(f) {
    const C = P.cmi, m = f.mult;
    const block = (name, base, rows) => `<div><h3>${name}</h3><p class="base">Base ${money(base)} × CMI × ${m.toFixed(4)}</p><div class="table-wrap"><table class="data"><thead><tr><th scope="col">Group</th><th scope="col">CMI</th><th scope="col">Rate</th></tr></thead><tbody>${rows.map(([g, c]) => `<tr><td>${g}</td><td>${c.toFixed(2)}</td><td>${money(base * c * m)}</td></tr>`).join("")}</tbody></table></div></div>`;
    $("group-grid").innerHTML =
      block("PT", f.R.pt, Object.entries(C.pt).map(([k, v]) => ["T" + k, v])) +
      block("OT", f.R.ot, Object.entries(C.ot).map(([k, v]) => ["T" + k, v])) +
      block("SLP", f.R.slp, Object.entries(C.slp).map(([k, v]) => ["S" + k, v])) +
      block("NTA", f.R.nta, Object.entries(C.nta).map(([k, v]) => ["N" + k, v])) +
      block("Nursing", f.R.nursing, C.nursing.map(([g, l, c]) => [`${g} <span class="tag">${l}</span>`, c])) +
      `<div><h3>Non-case-mix</h3><p class="base">Base ${money(f.R.non_case_mix)} × ${m.toFixed(4)}</p><div class="table-wrap"><table class="data"><tbody><tr><td>Per day</td><td>${money(f.R.non_case_mix * m)}</td></tr></tbody></table></div></div>`;
  }

  function renderYoy(hp) {
    const a = factors("fy26"), b = factors("fy27"), C = P.cmi;
    const rows = [
      ["PT", "T" + hp.pt, C.pt[hp.pt], "pt"], ["OT", "T" + hp.pt, C.ot[hp.pt], "ot"], ["SLP", "S" + hp.slp, C.slp[hp.slp], "slp"],
      ["Nursing", hp.nursGroup, hp.nursCmi, "nursing"], ["NTA", "N" + hp.nta, C.nta[hp.nta], "nta"], ["Non-case-mix", "—", 1, "non_case_mix"],
    ];
    let t26 = 0, t27 = 0;
    const body = rows.map(([name, g, c, k]) => {
      const v26 = a.R[k] * c * a.wageOnly, v27 = b.R[k] * c * b.wageOnly;
      t26 += v26; t27 += v27;
      return yoyRow(name, g, c.toFixed(2), v26, v27);
    });
    body.push(yoyRow("Total per day", hp.h.slice(0, 4), "", t26, t27, true));
    $("yoy-table").tBodies[0].innerHTML = body.join("");
    const p = state.prov;
    const pct = (x, y) => ((y / x - 1) * 100).toFixed(2) + "%";
    $("yoy-summary").innerHTML =
      `<div><span class="k">Per day, days 4 to 20, before VBP</span><span class="v">${money(t27 - t26)}</span><span class="s">${money(t26)} → ${money(t27)} (${pct(t26, t27)})</span></div>` +
      `<div><span class="k">Wage index</span><span class="v">${p ? p.w6.toFixed(4) + " → " + p.w.toFixed(4) : "1.0000"}</span><span class="s">${p ? (p.cap ? "FY 2027 value limited by the 5% cap" : AREAS[p.cbn]) : "National"}</span></div>` +
      `<div><span class="k">Labor share</span><span class="v">71.9% → 72.0%</span><span class="s">FY 2026 → FY 2027</span></div>`;
  }
  function yoyRow(name, g, c, v26, v27, strong) {
    const d = v27 - v26, cls = d >= 0 ? "up" : "down";
    return `<tr${strong ? ' class="strong"' : ""}><td>${strong ? "<strong>" + name + "</strong>" : name}</td><td>${g}</td><td>${c}</td><td>${money(v26)}</td><td>${money(v27)}</td><td class="${cls}">${d >= 0 ? "+" : ""}${money(d)}</td><td class="${cls}">${d >= 0 ? "+" : ""}${((v27 / v26 - 1) * 100).toFixed(2)}%</td></tr>`;
  }

  function renderPartB() {
    if (!PARTB || !GPCI) return;
    const p = state.prov;
    const key = p ? p.l : null;
    const g27 = (key && GPCI.g27[key]) || null, g26 = (key && GPCI.g26[key]) || null;
    $("partb-note").textContent = g27
      ? `Non-facility rates for Medicare locality ${g27.n} (${g27.st}). The MPPR rate applies to each added therapy service on the same day (50% off practice expense).`
      : "Pick a facility to use its Medicare payment locality. Until then, rates use national values (all GPCIs 1.0).";
    const G27 = g27 ? g27.g : [1, 1, 1], G26 = g26 ? g26.g : [1, 1, 1];
    const pay = (r, G, cf, mppr) => r ? (r[0] * G[0] + r[1] * G[1] * (mppr ? 0.5 : 1) + r[2] * G[2]) * cf : null;
    const q = $("partb-filter").value.trim().toLowerCase();
    const rows = PARTB.codes.filter((c) => !q || c.c.toLowerCase().includes(q) || c.d.toLowerCase().includes(q)).map((c) => {
      const a = pay(c.r27, G27, PARTB.cf27, false), am = c.r27 && c.r27[3] ? pay(c.r27, G27, PARTB.cf27, true) : null;
      const b = pay(c.r26, G26, PARTB.cf26, false), bm = c.r26 && c.r26[3] ? pay(c.r26, G26, PARTB.cf26, true) : null;
      const tag = !c.r26 ? '<span class="tag">New 2027</span>' : !c.r27 ? '<span class="tag">Deleted 2027</span>' : "";
      let ch = "—";
      if (a != null && b != null && b > 0) { const d = a - b; ch = `<span class="${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : ""}${((a / b - 1) * 100).toFixed(1)}%</span>`; }
      const f = (v) => v == null ? "—" : money(v);
      return `<tr><td>${c.c}</td><td class="wrap">${esc(c.d)}${tag}</td><td>${f(a)}</td><td>${f(am)}</td><td>${f(b)}</td><td>${f(bm)}</td><td>${ch}</td></tr>`;
    });
    $("partb-table").tBodies[0].innerHTML = rows.join("") || '<tr><td colspan="7">No codes match.</td></tr>';
  }

  // ---------- provider search ----------
  function setupCombo() {
    const input = $("provider-input"), list = $("provider-list");
    let hits = [], active = -1;
    input.disabled = false;
    input.placeholder = "Search 14,681 facilities by name, city, ZIP, or CCN";
    const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; input.removeAttribute("aria-activedescendant"); };
    const show = () => {
      const q = input.value.trim().toLowerCase();
      if (q.length < 2) { close(); return; }
      const terms = q.split(/\s+/);
      hits = [];
      for (const p of PROV) {
        if (terms.every((t) => p._k.includes(t))) { hits.push(p); if (hits.length >= 25) break; }
      }
      list.innerHTML = hits.length
        ? hits.map((p, i) => `<li id="opt-${i}" role="option" aria-selected="false" data-i="${i}"><span class="opt-name">${esc(title(p.n))}</span><span class="opt-sub">${esc(title(p.y))}, ${p.s} ${p.z} · CCN ${p.c}</span></li>`).join("")
        : '<li class="opt-empty" role="option" aria-disabled="true">No facility matches. Try a city or CCN.</li>';
      list.hidden = false; input.setAttribute("aria-expanded", "true"); active = -1;
    };
    const pick = (p) => { choose(p); close(); };
    const move = (n) => {
      if (!hits.length) return;
      active = (active + n + hits.length) % hits.length;
      [...list.children].forEach((li, i) => li.setAttribute("aria-selected", i === active ? "true" : "false"));
      input.setAttribute("aria-activedescendant", "opt-" + active);
      list.children[active].scrollIntoView({ block: "nearest" });
    };
    input.addEventListener("input", show);
    input.addEventListener("focus", () => { if (input.value && !state.prov) show(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); if (list.hidden) show(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") { if (!list.hidden && hits.length) { e.preventDefault(); pick(hits[Math.max(active, 0)]); } }
      else if (e.key === "Escape") close();
    });
    list.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); pick(hits[+li.dataset.i]); } });
    input.addEventListener("blur", () => setTimeout(close, 120));
  }

  // ---------- HIPPS search ----------
  // All 28,800 PDPM HIPPS codes (first 4 characters): PT/OT A-P, SLP A-L, nursing A-Y, NTA A-F.
  const L = (a, b) => Array.from({ length: b.charCodeAt(0) - a.charCodeAt(0) + 1 }, (_, i) => String.fromCharCode(a.charCodeAt(0) + i));
  let CODES = null;
  const allCodes = () => CODES || (CODES = L("A", "P").flatMap((a) => L("A", "L").flatMap((b) => L("A", "Y").flatMap((c) => L("A", "F").map((d) => a + b + c + d)))));
  const MAX_HIPPS = 50;

  function setupHipps() {
    const input = $("hipps-input"), list = $("hipps-list"), note = $("hipps-note");
    let hits = [], active = -1;
    const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; input.removeAttribute("aria-activedescendant"); };
    // On focus the current code is selected, so show the whole list from the start.
    const show = (whole) => {
      const q = whole ? "" : input.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
      const codes = allCodes();
      const starts = [], has = [];
      for (const c of codes) {
        if (!q || c.startsWith(q)) starts.push(c);
        else if (c.includes(q)) has.push(c);
      }
      const all = starts.concat(has);
      hits = all.slice(0, MAX_HIPPS);
      const f = factors("fy27");
      const rows = hits.map((c, i) => {
        const hp = parseHipps(c);
        const rate = day(hp, 10, f).total;
        return `<li id="hopt-${i}" role="option" aria-selected="false" data-i="${i}"><span class="hipps-code">${c}</span><span class="hipps-rate">${usd0.format(rate)}/day</span><span class="opt-sub">PT/OT T${hp.pt} · SLP S${hp.slp} · ${hp.nursGroup} · NTA N${hp.nta}</span></li>`;
      });
      if (!all.length) rows.push('<li class="opt-empty" role="option" aria-disabled="true">No HIPPS code matches. Letters: PT/OT A-P, SLP A-L, nursing A-Y, NTA A-F.</li>');
      else if (all.length > hits.length) rows.push(`<li class="opt-empty" role="option" aria-disabled="true">${hits.length} of ${all.length.toLocaleString("en-US")} codes. Type more letters to narrow the list.</li>`);
      if (hits.length) rows.unshift(`<li class="opt-head" aria-hidden="true"><span>Code</span><span>${state.prov ? "Facility" : "National"} rate, days 4-20</span></li>`);
      list.innerHTML = rows.join("");
      list.hidden = false; input.setAttribute("aria-expanded", "true"); active = -1; list.scrollTop = 0;
    };
    const pick = (code) => { state.hipps = code; input.value = code; close(); render(); };
    const move = (n) => {
      if (!hits.length) return;
      active = (active + n + hits.length) % hits.length;
      [...list.querySelectorAll("li[data-i]")].forEach((li, i) => li.setAttribute("aria-selected", i === active ? "true" : "false"));
      input.setAttribute("aria-activedescendant", "hopt-" + active);
      $("hopt-" + active).scrollIntoView({ block: "nearest" });
    };
    input.addEventListener("input", () => {
      // A full code typed by hand (4 or 5 characters) updates the rates at once.
      if (parseHipps(input.value)) { state.hipps = input.value.trim().toUpperCase(); render(); }
      show();
    });
    // Select the code on focus so typing replaces it. A click would clear that selection on mouseup.
    let keepSelection = false;
    input.addEventListener("focus", () => { input.select(); keepSelection = true; show(true); });
    input.addEventListener("mouseup", (e) => { if (keepSelection) { e.preventDefault(); keepSelection = false; } });
    input.addEventListener("click", () => { if (list.hidden) show(input.value.toUpperCase() === state.hipps); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); if (list.hidden) show(input.value.toUpperCase() === state.hipps); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") { if (!list.hidden && hits.length) { e.preventDefault(); pick(hits[Math.max(active, 0)]); } }
      else if (e.key === "Escape") { close(); input.value = state.hipps; }
    });
    list.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); pick(hits[+li.dataset.i]); } });
    // Leaving the field with a partial code keeps the last full code.
    input.addEventListener("blur", () => setTimeout(() => { close(); input.value = state.hipps; note.className = "field-note"; }, 120));
  }

  function choose(p) {
    state.prov = p;
    $("provider-input").value = p ? `${title(p.n)} — ${title(p.y)}, ${p.s}` : "";
    $("provider-note").textContent = p ? `${title(p.a)}, ${title(p.y)}, ${p.s} ${p.z} · ${title(p.k)} County · CCN ${p.c}` : "Search by name, city, state, ZIP, or CCN.";
    render();
  }

  // ---------- tabs ----------
  function setupTabs() {
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    const select = (t, focus) => {
      tabs.forEach((x) => { const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; $(x.getAttribute("aria-controls")).hidden = !on; });
      if (focus) t.focus();
    };
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => select(t));
      t.addEventListener("keydown", (e) => {
        const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (n) { e.preventDefault(); select(tabs[(i + n + tabs.length) % tabs.length], true); }
      });
    });
  }

  // ---------- url ----------
  function syncUrl() {
    const u = new URL(location.href);
    state.prov ? u.searchParams.set("ccn", state.prov.c) : u.searchParams.delete("ccn");
    u.searchParams.set("hipps", state.hipps.toUpperCase());
    u.searchParams.set("days", `${state.from}-${state.to}`);
    history.replaceState(null, "", u);
  }

  async function init() {
    setupTabs();
    const q = new URLSearchParams(location.search);
    const qh = (q.get("hipps") || "").trim().toUpperCase().slice(0, 5);
    if (/^[A-P][A-L][A-Y][A-F][0-9A-Z]?$/.test(qh)) state.hipps = qh;
    $("hipps-input").value = state.hipps;
    const dm = /^(\d{1,3})-(\d{1,3})$/.exec(q.get("days") || "");
    if (dm) { state.from = +dm[1]; state.to = +dm[2]; $("day-from").value = state.from; $("day-to").value = state.to; }
    $("day-from").addEventListener("input", (e) => { state.from = +e.target.value; render(); });
    $("day-to").addEventListener("input", (e) => { state.to = +e.target.value; render(); });
    $("partb-filter").addEventListener("input", renderPartB);

    P = await load("pdpm");
    setupHipps();
    render();
    const [prov, gpci, partb] = await Promise.all([
      load("providers"),
      load("gpci"),
      load("partb"),
    ]);
    AREAS = prov.areas; GPCI = gpci; PARTB = partb;
    const cols = prov.cols;
    PROV = prov.rows.map((r) => {
      const o = Object.fromEntries(cols.map((k, i) => [k, r[i]]));
      o._k = `${o.n} ${o.y} ${o.s} ${o.z} ${o.c} ${o.k}`.toLowerCase();
      return o;
    });
    $("built-date").textContent = prov.built;
    setupCombo();
    const ccn = q.get("ccn");
    const hit = ccn && PROV.find((p) => p.c === ccn);
    if (hit) choose(hit); else render();
  }

  init().catch((err) => {
    console.error(err);
    $("provider-note").textContent = "The facility list did not load. Reload the page to try again.";
    $("provider-note").className = "field-note err";
  });
})();
