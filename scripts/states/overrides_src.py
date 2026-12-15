"""Source for data/states/overrides.json: the one-line summary, the rate-date schedule and
the Medicaid capture notes for each state. Edit this file, then run it:

    python3 -I scripts/states/overrides_src.py

kind: picture      the MDS on file on each date sets the rate
      quarter_end  assessments in each quarter set a later rate (time-weighted)
      per_resident each assessment changes that resident's rate
      none         the Medicaid rate does not move with the MDS
      unknown      not confirmed
nta:  True when the state's Medicaid case mix scores NTA as well as nursing.
dep:  True when depression and restorative splits move the state's nursing group.
"""

import json
import os

Q_END = ["03-31", "06-30", "09-30", "12-31"]
Q_START = ["01-01", "04-01", "07-01", "10-01"]

S = {
    # code: (summary, kind, dates, note, dep, nta)
    "TX": ("Texas pays each Medicaid resident's rate from a Texas version of PDPM, nursing and NTA, since September 1, 2025.", "per_resident", None, "", False, True),
    "LA": ("Louisiana sets Medicaid rates from all five PDPM components, averaged over each quarter, since July 1, 2025.", "quarter_end", Q_END, "Each quarter sets the rate two quarters later.", True, True),
    "CO": ("Colorado uses the PDPM nursing component for its quarterly Medicaid case-mix index.", "unknown", None, "", True, False),
    "UT": ("Utah sets a quarterly Medicaid case-mix index from PDPM-based MDS data for Medicaid residents.", "quarter_end", Q_END, "Each quarter sets the rate two quarters later.", None, None),
    "OK": ("Oklahoma pays a Medicaid base rate plus cost add-ons, with no case mix. Four MDS quality measures earn Pay-for-Performance dollars.", "none", None, "", False, False),
    "AR": ("Arkansas pays a cost-based Medicaid rate for each facility, with no MDS case mix.", "none", None, "", False, False),
    "NM": ("New Mexico pays a high or low level-of-care Medicaid rate, with no MDS case mix.", "none", None, "", False, False),
    "AZ": ("Arizona pays Medicaid by level of care and region, with no MDS case mix.", "none", None, "", False, False),
    "OH": ("Ohio is moving its Medicaid direct care rate to the PDPM nursing component, averaged over Medicaid residents each quarter.", "quarter_end", Q_END, "Two quarters set each January 1 and July 1 rate.", True, False),
    "IN": ("Indiana still pays on a RUG-IV score from the last OSA data. PDPM manuals took effect in 2026, and the first PDPM-paid rates are expected July 1, 2027.", "unknown", None, "", None, None),
    "IL": ("Illinois pays Medicaid on the PDPM nursing component, from Medicaid residents on a quarterly picture date.", "picture", Q_END, "It sets the rate two quarters later.", True, False),
    "MI": ("Michigan pays a facility-specific Medicaid rate from cost reports, with no MDS case mix.", "none", None, "", False, False),
    "WI": ("Wisconsin prices each Medicaid claim from the HIPPS code on the MDS, using the PDPM nursing and NTA groups.", "per_resident", None, "", True, True),
    "MN": ("Minnesota is phasing each Medicaid resident's rate onto the PDPM nursing classification.", "per_resident", None, "", True, False),
    "IA": ("Iowa adjusts the Medicaid direct care rate by a day-weighted PDPM nursing case-mix index each quarter.", "quarter_end", Q_END, "", True, False),
    "MO": ("Missouri adjusts the Medicaid patient care rate by the PDPM nursing case mix of Medicaid residents on four dates a year.", "picture", Q_START, "", True, False),
    "KS": ("Kansas adjusts Medicaid rates by the PDPM nursing case mix of Medicaid residents on the first day of each quarter.", "picture", Q_START, "", True, False),
    "NE": ("Nebraska pays each Medicaid resident by the PDPM nursing care level on the MDS.", "per_resident", None, "", True, False),
    "SD": ("South Dakota pays each Medicaid resident's direct care by the PDPM nursing case-mix weight.", "per_resident", None, "", True, False),
    "ND": ("North Dakota pays each resident on its own PDPM blend: nursing 60%, SLP 20% and NTA 20%.", "per_resident", None, "", True, True),
    "CT": ("Connecticut moved its Medicaid case-mix index to the PDPM nursing component on July 1, 2026, with a phase-in through 2029.", "quarter_end", Q_END, "Each quarter sets the rate one quarter later.", True, False),
    "ME": ("Maine pays MaineCare on the PDPM nursing component, with Maine weights, since January 1, 2025.", "unknown", None, "", True, False),
    "MA": ("MassHealth pays each resident a nursing rate by PDPM nursing group, under a 25-row payment table.", "per_resident", None, "", True, False),
    "NH": ("New Hampshire adjusts the Medicaid patient care rate by an all-payer PDPM nursing case mix on a picture date.", "unknown", None, "", True, False),
    "RI": ("Rhode Island pays each Medicaid day by the PDPM nursing letter of the HIPPS code on the MDS.", "per_resident", None, "", True, False),
    "VT": ("Vermont adjusts the Medicaid nursing rate each quarter by the PDPM nursing case mix of Medicaid residents.", "unknown", None, "", True, False),
    "NJ": ("New Jersey's Medicaid rate does not currently move with case mix. The RUG-based rule text appears dormant.", "none", None, "", False, False),
    "NY": ("New York froze its RUG-III Medicaid case mix in July 2023 and has proposed the PDPM nursing component.", "none", None, "", False, False),
    "PA": ("Pennsylvania is blending its Medicaid case mix from RUG-III to PDPM nursing, reaching 100% PDPM on January 1, 2027.", "picture", ["02-01", "05-01", "08-01", "11-01"], "It sets the rate two months later.", True, False),
    "DE": ("We could not confirm Delaware's current Medicaid case-mix method from the state's own documents.", "unknown", None, "", None, None),
    "MD": ("Maryland pays the Medicaid nursing rate on the PDPM nursing component, averaged over each quarter, since July 1, 2025.", "quarter_end", Q_END, "", True, False),
    "DC": ("DC still pays each Medicaid resident on RUG-IV, from an Optional State Assessment sent with every OBRA MDS.", "per_resident", None, "", False, False),
    "WA": ("Washington adjusts the Medicaid direct care rate twice a year by a day-weighted PDPM nursing case mix.", "quarter_end", Q_END, "Data closes one month after the quarter ends.", True, False),
    "OR": ("Oregon pays flat statewide Medicaid rates by level of care, with no MDS case mix.", "none", None, "", False, False),
    "CA": ("California pays a facility-specific, cost-based Medi-Cal rate, with no MDS case mix.", "none", None, "", False, False),
    "NV": ("Nevada is blending its Medicaid case mix from RUG-III to PDPM, reviewed for nursing, NTA and SLP.", "unknown", None, "", None, None),
    "ID": ("Idaho sets a quarterly Medicaid case-mix index from residents on the first day of each quarter, moving from RUG-III to PDPM.", "picture", Q_START, "It sets the next quarter's rate.", None, None),
    "MT": ("Montana pays one flat Medicaid rate to every facility, plus a Five-Star quality add-on.", "none", None, "", False, False),
    "WY": ("Wyoming adjusts Medicaid rates each quarter by a day-weighted PDPM nursing case mix, approved in November 2026.", "quarter_end", Q_END, "", True, False),
    "AK": ("Alaska pays a facility-specific, cost-based Medicaid rate, with no MDS case mix.", "none", None, "", False, False),
    "HI": ("Hawaii adjusts the Medicaid direct care rate by the PDPM case mix of all residents, twice a year.", "picture", ["02-01", "05-01", "08-01", "11-01"], "Two dates set each January 1 and July 1 rate.", None, None),
    "VA": ("Virginia pays each Medicaid claim by the resident's PDPM code, using all five components, since October 1, 2025.", "per_resident", None, "", True, True),
    "WV": ("West Virginia pays each Medicaid claim by the PDPM nursing letter of the HIPPS code, since October 1, 2024.", "per_resident", None, "", True, False),
    "NC": ("North Carolina is blending to a PDPM case mix of nursing, NTA and SLP, reaching 100% on January 1, 2028.", "quarter_end", Q_END, "Each quarter sets the rate two quarters later.", True, True),
    "SC": ("South Carolina pays a cost-based Medicaid rate, with no MDS case mix in the base rate.", "none", None, "", False, False),
    "GA": ("Georgia pays the Medicaid nursing rate on the PDPM nursing component, from a quarterly snapshot, since July 1, 2024.", "picture", Q_END, "The state picks each resident's MDS by completion date, and the quarter sets the rate about one quarter later.", True, False),
    "FL": ("Florida's Medicaid rate has no acuity adjustment, so it does not move with the MDS.", "none", None, "", False, False),
    "AL": ("Alabama pays a cost-based Medicaid rate with ceilings, with no MDS case mix.", "none", None, "", False, False),
    "MS": ("Mississippi moved to a facility-wide PDPM case mix of all five components on January 1, 2026.", "quarter_end", Q_END, "Each quarter sets the rate two quarters later.", True, True),
    "TN": ("Tennessee adjusts the Medicaid direct care rate by a time-weighted PDPM nursing case mix, twice a year.", "unknown", None, "", True, False),
    "KY": ("Kentucky adjusts the Medicaid rate by a time-weighted PDPM nursing case mix each quarter, at 100% since April 1, 2025.", "quarter_end", Q_END, "Each quarter sets the rate two quarters later.", True, False),
}


def capture(name, dep, nta, kind):
    if kind == "none":
        no = ["No Medicaid change", f"{name} Medicaid does not move with the MDS."]
        return {"dep": no, "iv": no, "rest": no}
    if dep is None:
        return None
    out = {}
    out["dep"] = (["Counts", f"Depression moves the PDPM nursing group that {name} Medicaid pays on."] if dep
                  else ["No Medicaid change", f"{name}'s nursing groups have no depression split."])
    out["rest"] = (["Counts", f"Two or more restorative programs move the nursing group in reduced physical function."] if dep
                   else ["No Medicaid change", f"{name}'s nursing groups have no restorative split."])
    out["iv"] = (["Counts", f"{name} Medicaid scores NTA points as well as nursing."] if nta
                 else ["No Medicaid change", f"{name} Medicaid uses the nursing part of PDPM only."])
    return out


def check(name, kind, nta):
    items = "Nursing and NTA items" if nta else "Depression, restorative and function items"
    if kind == "picture":
        return f"{items} on Medicaid MDS before each {name} picture date"
    if kind == "quarter_end":
        return f"{items} on Medicaid MDS before each quarter closes"
    if kind == "per_resident":
        return f"{items} on every Medicaid MDS, since each one sets that resident's rate"
    return None


NAMES = {"TX": "Texas", "LA": "Louisiana", "CO": "Colorado", "UT": "Utah", "OK": "Oklahoma", "AR": "Arkansas",
         "NM": "New Mexico", "AZ": "Arizona", "OH": "Ohio", "IN": "Indiana", "IL": "Illinois", "MI": "Michigan",
         "WI": "Wisconsin", "MN": "Minnesota", "IA": "Iowa", "MO": "Missouri", "KS": "Kansas", "NE": "Nebraska",
         "SD": "South Dakota", "ND": "North Dakota", "CT": "Connecticut", "ME": "Maine", "MA": "Massachusetts",
         "NH": "New Hampshire", "RI": "Rhode Island", "VT": "Vermont", "NJ": "New Jersey", "NY": "New York",
         "PA": "Pennsylvania", "DE": "Delaware", "MD": "Maryland", "DC": "DC", "WA": "Washington", "OR": "Oregon",
         "CA": "California", "NV": "Nevada", "ID": "Idaho", "MT": "Montana", "WY": "Wyoming", "AK": "Alaska",
         "HI": "Hawaii", "VA": "Virginia", "WV": "West Virginia", "NC": "North Carolina", "SC": "South Carolina",
         "GA": "Georgia", "FL": "Florida", "AL": "Alabama", "MS": "Mississippi", "TN": "Tennessee", "KY": "Kentucky"}

STATUS_FIX = {"IN": "transitioning"}

out = {}
for code, (summary, kind, dates, note, dep, nta) in S.items():
    name = NAMES[code]
    entry = {"summary": summary, "snapshot_kind": kind}
    if dates:
        entry["snapshot_md"] = dates
    if note:
        entry["snapshot_note"] = note
    cap = capture(name, dep, nta, kind)
    if cap:
        entry["medicaid_capture"] = cap
    chk = check(name, kind, nta) if dep is not None and kind != "none" else None
    if chk:
        entry["foster_medicaid_check"] = chk
    if code in STATUS_FIX:
        entry["status"] = STATUS_FIX[code]
    out[code] = entry

root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
with open(os.path.join(root, "data/states/overrides.json"), "w", encoding="utf-8") as handle:
    json.dump(out, handle, indent=1, ensure_ascii=False)
    handle.write("\n")
print(len(out), "overrides")
