# States pages

`/states` and `/states/<state>` are static pages that `build.py` generates.

## Files

- `data/states/rules.json`: the Medicaid case-mix rules for each state, with sources and a checked date. `merge_research.py` writes it from research JSON files (`states_*.json`) and `data/states/overrides.json`.
- `data/states/source_fixes.json`: replacements for sources that moved after the research, and small text fixes. `merge_research.py` also removes the researchers' reading notes ("search excerpt", "not read", "HTTP 403") from the public text.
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

## Keep the pages current

Three checks keep the state rules from going out of date.

- **Weekly watcher.** `.github/workflows/states-watch.yml` runs `watch.js` every Monday at 13:00 UTC. You can also start it from the Actions tab. It reads every source in `rules.json` and compares it with the copy from the last run. The copies are kept on the `states-watch-data` branch. The watcher opens or updates one GitHub issue (label `states-watch`) for each state that has one of these:
  - a source that changed (with the changed lines for web pages)
  - a source that moved or was removed
  - a key date in the timeline that has passed since `checked_on`
  - a check that is due (75 days) or late (90 days)

  Sources that the watcher cannot read go to one issue: "sources to read by hand". The issues are assigned to Pranav, so GitHub emails him.
- **Summary email.** When there is something to check, the watcher also sends one email through Resend. Add two repository secrets in GitHub (Settings > Secrets and variables > Actions): `RESEND_API_KEY` and `STATES_WATCH_TO` (one or more addresses, separated by commas). Without them, the watcher only opens issues.
- **90-day limit.** A state's rules expire 90 days after `checked_on`. The state page then shows a "re-checking" notice and hides the rules, the map card shows "Re-checking this state", and `npm test` fails until the state is checked again.

When you check a state, update its facts and `checked_on` in `rules.json` (or in the research JSON, then run the merge), rebuild, and close the issue after the change is live.

To run the watcher on your computer without opening issues:

```bash
node scripts/states/watch.js --state-dir .states-watch --dry-run
```
