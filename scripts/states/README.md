# States pages

`/states` and `/states/<state>` are static pages that `build.py` generates.

## Files

- `data/states/rules.json`: the Medicaid case-mix rules for each state, with sources and a checked date. `merge_research.py` writes it from research JSON files (`states_*.json`) and `data/states/overrides.json`.
- `overrides_src.py`: the one-line summary, the rate-date schedule, and the Medicaid capture notes for each state. It writes `data/states/overrides.json`.
- `build.py`: writes `states/index.html` (served at `/states`), `states/<state>.html`, and `lib/state-pages.js` (the slug list for the sitemap). It reads `data/pdpm-2027/` for the Medicare figures.

## Update the pages

1. Change the research JSON or `overrides_src.py`.
2. Run these commands from the repository root:

   ```bash
   python3 -I scripts/states/overrides_src.py
   python3 -I scripts/states/merge_research.py <folder with states_*.json>
   python3 -I scripts/states/build.py
   ```

3. Run `npm test`.

The next rate date rolls forward in the browser, so the pages do not go stale when a date passes. The rules themselves change: check the states with scheduled changes each quarter.
