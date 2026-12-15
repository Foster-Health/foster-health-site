"""Merge the per-region research files and hand-written overrides into data/states/rules.json.

    python3 -I scripts/states/merge_research.py RESEARCH_DIR

RESEARCH_DIR holds states_*.json files: one JSON array per region, one object per state.
data/states/overrides.json adds the fields the pages need that the research does not give
in a fixed form: a one-line summary and the rate-date schedule.
data/states/source_fixes.json replaces or removes sources that moved after the research.
Source titles lose the researchers' notes on how a source was read ("search excerpt",
"not opened", "HTTP 403"): those are working notes, not part of the document's name.
"""

import glob
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
KEEP = [
    "code", "state", "status", "components", "cmi_basis", "assessments_counted", "picture_dates",
    "missing_assessment_rule", "rate_update_frequency", "calculator", "key_dates", "mds_audits",
    "mds_nurse_points", "sources", "checked_on", "confidence",
]


# Phrases that record how a researcher read a source. They are working notes, not facts.
READ_NOTE = re.compile(
    r"(\b(per|via|from|seen|seen in|seen via|seen through|through|and)\s+)*(an?\s+)?("
    r"secondary source|search (excerpt|snippet|summary|index|result)s?( only)?( of [^,;()]*)?"
    r"|consultant lead( only)?|lead only|title only|title seen|listing only|listed, not read"
    r"|not readable(: [^,;()]*)?|((the statute )?text |contents )?(was )?not (read|opened)|could not be opened"
    r"|automated fetch|certificate error|now redirects|HTTP \d+|\b40[34]\b[^,;()]*"
    r")",
    re.IGNORECASE,
)
FILLER = {"", "content", "only", "per", "and", "seen", "listed", "secondary"}


def clean_title(text):
    """Remove reading notes inside parentheses; keep everything else as written."""

    def keep(match):
        parts = []
        for group in match.group(2).split(";"):
            pieces = []
            for piece in group.split(","):
                cleaned = re.sub(r"\s+", " ", READ_NOTE.sub("", piece)).strip(" ,;")
                cleaned = re.sub(r"\s+(and|per)$", "", cleaned)
                if cleaned.lower() not in FILLER:
                    pieces.append(cleaned)
            if pieces:
                parts.append(", ".join(pieces))
        if not parts:
            return ""
        return f"{match.group(1)}({'; '.join(parts)})"

    return re.sub(r"(\s*)\(([^()]*)\)", keep, text).strip()


TEXT_FIELDS = [
    "components", "cmi_basis", "assessments_counted", "picture_dates", "missing_assessment_rule",
    "rate_update_frequency", "calculator", "mds_audits",
]


def clean_text(rule):
    """Drop the researchers' reading notes from the public rule text and timeline."""
    for key in TEXT_FIELDS:
        if isinstance(rule.get(key), str):
            rule[key] = clean_title(rule[key])
    if rule.get("mds_nurse_points"):
        rule["mds_nurse_points"] = [clean_title(point) for point in rule["mds_nurse_points"]]
    for item in rule.get("key_dates") or []:
        item["event"] = clean_title(item.get("event") or "")


def fix_sources(rule, fixes):
    sources = []
    for source in rule.get("sources") or []:
        if source.get("url") in fixes.get("sources", {}):
            source = fixes["sources"][source["url"]]
            if source is None:
                continue
        doc_date = source.get("doc_date")
        if isinstance(doc_date, str):
            doc_date = clean_title(doc_date)
            if re.sub(r"\s+", " ", READ_NOTE.sub("", doc_date)).strip(" ,;").lower() in FILLER:
                doc_date = None
        sources.append({**source, "title": clean_title(source.get("title") or ""), "doc_date": doc_date})
    rule["sources"] = sources
    for key, pairs in fixes.get("replace_text", {}).get(rule["code"], {}).items():
        for old, new in pairs:
            if old not in (rule.get(key) or ""):
                raise SystemExit(f"source_fixes.json: text not found in {rule['code']} {key}: {old!r}")
            rule[key] = rule[key].replace(old, new)
    drop = set(fixes.get("drop_key_dates", {}).get(rule["code"], []))
    if drop:
        rule["key_dates"] = [item for item in rule.get("key_dates") or [] if item.get("date") not in drop]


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
    with open(os.path.join(ROOT, "data/states/source_fixes.json"), encoding="utf-8") as handle:
        fixes = json.load(handle)
    for rule in rules.values():
        fix_sources(rule, fixes)
        clean_text(rule)
    out = [rules[code] for code in sorted(rules)]
    with open(os.path.join(ROOT, "data/states/rules.json"), "w", encoding="utf-8") as handle:
        json.dump(out, handle, indent=1, ensure_ascii=False)
        handle.write("\n")
    print(f"{len(out)} states in data/states/rules.json")


if __name__ == "__main__":
    main(sys.argv[1])
