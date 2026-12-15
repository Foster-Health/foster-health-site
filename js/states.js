// /states map page and state pages. Data comes from a JSON script tag in each page.
(function () {
  "use strict";

  const RAMP = ["#EEF1FF", "#C9D1FF", "#9AA8FF", "#6478FF", "#1F3BFF"];
  const money0 = (v) => "$" + Math.round(v).toLocaleString("en-US");
  const money2 = (v) => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtDate = (iso) =>
    new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  // The pages are static, so roll each month-day list forward to the next date after today.
  const pad = (n) => String(n).padStart(2, "0");
  function nextDate(md) {
    const now = new Date();
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const dates = [];
    for (const year of [now.getFullYear(), now.getFullYear() + 1]) md.forEach((m) => dates.push(`${year}-${m}`));
    return dates.filter((iso) => iso > today).sort()[0] || null;
  }
  function refreshDate(d) {
    if (d.md && d.md.length) d.snapshot = nextDate(d.md);
  }
  // A state whose rules were checked more than STALE_DAYS ago is shown as being re-checked.
  // Keep in step with STALE_DAYS in scripts/states/build.py.
  const STALE_DAYS = 90;
  const isStale = (d) =>
    !d.checked || (new Date() - new Date(d.checked + "T00:00:00")) / 86400000 > STALE_DAYS;
  const daysTo = (iso) => Math.max(0, Math.ceil((new Date(iso + "T00:00:00") - new Date()) / 86400000));

  function mapPage(data) {
    data.forEach(refreshDate);
    document.querySelectorAll("#state-table tbody tr").forEach((row) => {
      const d = data.find((item) => item.code === row.dataset.code);
      if (d && isStale(d)) row.cells[1].lastChild.textContent = "Re-checking this state";
    });
    document.querySelectorAll("#state-table tbody tr").forEach((row) => {
      const d = data.find((item) => item.code === row.dataset.code);
      const cell = row.querySelector(".snap-cell");
      if (d && cell && d.snapshot) {
        cell.dataset.v = d.snapshot;
        cell.textContent = fmtDate(d.snapshot);
      }
    });
    const byCode = Object.fromEntries(data.map((d) => [d.code, d]));
    const map = document.getElementById("tilemap");
    const legend = document.getElementById("legend");
    const statusLegend = legend.innerHTML;
    const pick = document.getElementById("state-pick");
    const $ = (id) => document.getElementById(id);
    let selected = "GA";
    let lens = "status";
    let lastPointer = "mouse";

    const LENSES = {
      snap: {
        value: (d) => (d.snapshot ? daysTo(d.snapshot) : null),
        cuts: [15, 30, 60, 90],
        reverse: true,
        label: (v) => v + "d",
        legend: ["Under 15 days", "15–29 days", "30–59 days", "60–89 days", "90+ days"],
        none: "No date",
      },
      pd: {
        value: (d) => d.pd,
        cuts: [580, 610, 650, 700],
        label: (v) => "$" + Math.round(v),
        legend: ["Under $580", "$580–609", "$610–649", "$650–699", "$700+"],
      },
      n: {
        value: (d) => d.n,
        cuts: [100, 250, 400, 700],
        label: (v) => String(v),
        legend: ["Under 100", "100–249", "250–399", "400–699", "700+"],
      },
    };

    function bucket(v, cuts) {
      let b = 0;
      while (b < cuts.length && v >= cuts[b]) b += 1;
      return b;
    }

    function paint() {
      map.dataset.lens = lens;
      const conf = LENSES[lens];
      map.querySelectorAll(".tile").forEach((tile) => {
        const d = byCode[tile.dataset.code];
        const out = tile.querySelector(".tile-v");
        tile.classList.toggle("is-sel", d.code === selected);
        if (!conf) {
          out.textContent = "";
          return;
        }
        const v = conf.value(d);
        if (v === null) {
          tile.style.setProperty("--lbg", "#fff");
          tile.style.setProperty("--lfg", "#8A9196");
          out.textContent = "—";
          return;
        }
        let b = bucket(v, conf.cuts);
        if (conf.reverse) b = 4 - b;
        tile.style.setProperty("--lbg", RAMP[b]);
        tile.style.setProperty("--lfg", b === 4 ? "#fff" : "#0B1116");
        out.textContent = conf.label(v);
      });
      if (!conf) {
        legend.innerHTML = statusLegend;
        return;
      }
      const order = conf.reverse ? conf.legend.map((t, i) => [t, RAMP[4 - i]]) : conf.legend.map((t, i) => [t, RAMP[i]]);
      legend.innerHTML =
        order.map(([t, c]) => `<li><span class="swatch" style="background:${c}"></span>${t}</li>`).join("") +
        (conf.none ? `<li><span class="swatch" style="background:#fff;border:1px solid #CFCFC8"></span>${conf.none}</li>` : "");
    }

    function show(code, pinned) {
      const d = byCode[code];
      if (!d) return;
      $("card-k").textContent = pinned ? "Selected state" : "Preview · click to open";
      $("card-name").textContent = d.name;
      $("card-dot").className = "sdot s-" + d.status;
      const stale = isStale(d);
      $("card-status").textContent = stale ? "Re-checking this state" : d.statusLabel;
      const snap = $("card-snap");
      if (stale) {
        snap.innerHTML =
          '<p class="snap-k">Next date that moves the Medicaid rate</p>' +
          `<p>We are re-checking ${d.name}'s Medicaid rules. Open the brief for the sources.</p>`;
      } else if (d.snapshot) {
        const days = daysTo(d.snapshot);
        snap.innerHTML =
          '<p class="snap-k">Next date that moves the Medicaid rate</p>' +
          `<p class="snap-n">${days} day${days === 1 ? "" : "s"}</p>` +
          `<p>${fmtDate(d.snapshot)}. ${d.snapText}</p>`;
      } else {
        snap.innerHTML = '<p class="snap-k">Next date that moves the Medicaid rate</p>' + `<p>${d.snapText}</p>`;
      }
      $("card-checks").innerHTML = d.checks.map((c) => `<li>${c}</li>`).join("");
      $("card-n").textContent = d.n.toLocaleString("en-US");
      $("card-wi").textContent = d.wi.toFixed(4);
      $("card-pd").textContent = money0(d.pd);
      $("card-open").href = "/states/" + d.slug;
      $("card-open").textContent = "Open the " + d.name + " brief";
      $("card-talk").textContent = "See what Foster finds in your " + d.name + " charts";
    }

    function select(code) {
      selected = code;
      pick.value = code;
      show(code, true);
      paint();
    }

    map.addEventListener("pointerdown", (e) => {
      lastPointer = e.pointerType || "mouse";
    });
    map.addEventListener("mouseover", (e) => {
      const tile = e.target.closest(".tile");
      if (tile && lastPointer === "mouse") show(tile.dataset.code, tile.dataset.code === selected);
    });
    map.addEventListener("mouseleave", () => show(selected, true));
    map.addEventListener("focusin", (e) => {
      const tile = e.target.closest(".tile");
      if (tile) show(tile.dataset.code, tile.dataset.code === selected);
    });
    map.addEventListener("click", (e) => {
      const tile = e.target.closest(".tile");
      if (!tile) return;
      // Touch: the first tap shows the card, a second tap on the same state opens its page.
      if (lastPointer !== "mouse" && tile.dataset.code !== selected) {
        e.preventDefault();
        select(tile.dataset.code);
        if (window.matchMedia("(max-width: 900px)").matches) {
          document.getElementById("card").scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }
    });
    pick.addEventListener("change", () => select(pick.value));
    document.querySelectorAll(".lenses button").forEach((button) => {
      button.addEventListener("click", () => {
        lens = button.dataset.lens;
        document.querySelectorAll(".lenses button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
        paint();
      });
    });

    // Sortable table.
    const table = document.getElementById("state-table");
    table.querySelectorAll("th button").forEach((button) => {
      button.addEventListener("click", () => {
        const col = Number(button.dataset.sort);
        const th = button.parentElement;
        const dir = th.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending";
        table.querySelectorAll("th").forEach((h) => h.removeAttribute("aria-sort"));
        th.setAttribute("aria-sort", dir);
        const body = table.tBodies[0];
        const rows = Array.from(body.rows);
        const key = (row) => {
          const cell = row.cells[col];
          const v = cell.dataset.v;
          return v !== undefined && v !== "" && !isNaN(Number(v)) ? Number(v) : (v || cell.textContent.trim());
        };
        rows.sort((a, b) => {
          const x = key(a);
          const y = key(b);
          const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
          return dir === "ascending" ? r : -r;
        });
        rows.forEach((row) => body.appendChild(row));
      });
    });

    select("GA");
  }

  function statePage(d) {
    if (isStale(d)) {
      document.querySelectorAll(".stale-hide").forEach((el) => (el.hidden = true));
      document.getElementById("stale-note").hidden = false;
    }
    refreshDate(d);
    const when = document.getElementById("snap-when");
    if (when && d.snapshot) when.textContent = fmtDate(d.snapshot);
    const days = document.getElementById("snap-days");
    if (days && d.snapshot) days.textContent = daysTo(d.snapshot);

    const adj = (d.ls * d.wi + 1 - d.ls) * d.vbp;
    const CAP = {
      dep: {
        rate: d.rates.nursing, from: 1.76, to: 2.12, nta: false,
        day: "Nursing group HBC1 to HBC2, every day of the stay.",
        how: `Nursing rate $${d.rates.nursing} × CMI change 0.36 × wage adjustment × VBP.`,
      },
      iv: {
        rate: d.rates.nta, from: 0.68, to: 1.26, nta: true,
        day: "NTA 0 to 5 points (NF to ND), day 4 and later. Days 1–3 pay three times this.",
        how: `NTA rate $${d.rates.nta} × CMI change 0.58 × wage adjustment × VBP. NTA pays 300% on days 1–3.`,
      },
      rest: {
        rate: d.rates.nursing, from: 1.07, to: 1.15, nta: false,
        day: "Nursing group PBC1 to PBC2, every day of the stay.",
        how: `Nursing rate $${d.rates.nursing} × CMI change 0.08 × wage adjustment × VBP.`,
      },
    };

    function render(key) {
      const c = CAP[key];
      const perDay = c.rate * (c.to - c.from) * adj;
      document.getElementById("w-day").textContent = "+" + money2(perDay);
      document.getElementById("w-day-s").textContent = c.day;
      document.getElementById("w-stay").textContent = "+" + money0(perDay * (c.nta ? 36 : 30));
      document.getElementById("w-stay-s").textContent = c.nta ? "3 days at 300% plus 27 days at 100%." : "30 days in the same group.";
      document.getElementById("w-mcaid").textContent = d.mcaid[key][0];
      document.getElementById("w-mcaid-s").textContent = d.mcaid[key][1];
      document.getElementById("w-how").textContent = c.how;
      document.querySelectorAll(".picks button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pick === key)));
    }
    document.querySelectorAll(".picks button").forEach((b) => b.addEventListener("click", () => render(b.dataset.pick)));
    render("dep");
  }

  const all = document.getElementById("states-data");
  if (all) mapPage(JSON.parse(all.textContent));
  const one = document.getElementById("state-data");
  if (one) statePage(JSON.parse(one.textContent));
})();
