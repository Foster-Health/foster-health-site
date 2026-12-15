"""Merge the per-region research files and hand-written overrides into data/states/rules.json.

    python3 -I scripts/states/merge_research.py RESEARCH_DIR

RESEARCH_DIR holds states_*.json files: one JSON array per region, one object per state.
data/states/overrides.json adds the fields the pages need that the research does not give
in a fixed form: a one-line summary and the rate-date schedule.
"""

import glob
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
KEEP = [
    "code", "state", "status", "components", "cmi_basis", "assessments_counted", "picture_dates",
    "missing_assessment_rule", "rate_update_frequency", "calculator", "key_dates", "mds_audits",
    "mds_nurse_points", "sources", "checked_on", "confidence",
]


def main(research_dir):
    rules = {}
    for path in sorted(glob.glob(os.path.join(research_dir, "states_*.json"))):
        with open(path, encoding="utf-8") as handle:
            for record in json.load(handle):
                rules[record["code"]] = {key: record.get(key) for key in KEEP}
    with open(os.path.join(ROOT, "data/states/overrides.json"), encoding="utf-8") as handle:
        overrides = json.load(handle)
    for code, extra in overrides.items():
        rules.setdefault(code, {"code": code, "status": "unknown"}).update(extra)
    out = [rules[code] for code in sorted(rules)]
    with open(os.path.join(ROOT, "data/states/rules.json"), "w", encoding="utf-8") as handle:
        json.dump(out, handle, indent=1, ensure_ascii=False)
        handle.write("\n")
    print(f"{len(out)} states in data/states/rules.json")


if __name__ == "__main__":
    main(sys.argv[1])
