"""Build the PDPM rate calculator data from public CMS files. Usage: python3 -I build.py RAW_DIR OUT_DIR"""
import csv, json, re, sys
from pathlib import Path

RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

def rows(p, enc="utf-8-sig"):
    try:
        return list(csv.reader(open(p, encoding=enc)))
    except UnicodeDecodeError:
        return list(csv.reader(open(p, encoding="latin-1")))

ALIAS = {r"\bCT\b": "CONNECTICUT", r"\bVLY\b": "VALLEY", r"^NW\b": "NORTHWEST", r"^WRANGELL$": "WRANGELL CITY",
         r"^NORTHWEST ARCTIC$": "NORTHWEST ARTIC", r"BOROUH": "BOROUGH", r"\bPLANNING REGION\b": ""}
def norm(s):
    s = s.upper().strip()
    for a, b in ALIAS.items(): s = re.sub(a, b, s).replace("&", "AND").replace("SAINT ", "ST ").replace("STE ", "STE ")
    s = re.sub(r"\b(COUNTY|PARISH|BOROUGH|CENSUS AREA|MUNICIPALITY|MUNICIPIO|CITY AND BOROUGH)\b", "", s)
    return re.sub(r"[^A-Z0-9]", "", s)

STATES = dict(AL="Alabama", AK="Alaska", AZ="Arizona", AR="Arkansas", CA="California", CO="Colorado", CT="Connecticut",
  DE="Delaware", DC="District of Columbia", FL="Florida", GA="Georgia", HI="Hawaii", ID="Idaho", IL="Illinois", IN="Indiana",
  IA="Iowa", KS="Kansas", KY="Kentucky", LA="Louisiana", ME="Maine", MD="Maryland", MA="Massachusetts", MI="Michigan",
  MN="Minnesota", MS="Mississippi", MO="Missouri", MT="Montana", NE="Nebraska", NV="Nevada", NH="New Hampshire",
  NJ="New Jersey", NM="New Mexico", NY="New York", NC="North Carolina", ND="North Dakota", OH="Ohio", OK="Oklahoma",
  OR="Oregon", PA="Pennsylvania", PR="Puerto Rico", RI="Rhode Island", SC="South Carolina", SD="South Dakota",
  TN="Tennessee", TX="Texas", UT="Utah", VT="Vermont", VA="Virginia", VI="Virgin Islands", WA="Washington",
  WV="West Virginia", WI="Wisconsin", WY="Wyoming", GU="Guam")
NAME2ST = {v.upper(): k for k, v in STATES.items()}

# ---- Wage index tables per year: CBSA -> value (Table A) and state -> rural value (Table B)
def table_a(p):
    out, cb, wi, names = {}, None, None, {}
    for r in rows(p)[1:]:
        if len(r) < 4: continue
        if r[0].strip():
            cb, wi, nm = r[0].strip(), r[3].strip(), r[1].strip()
            if cb.isdigit() and re.fullmatch(r"[\d.]+", wi):
                out[cb] = float(wi); names[cb] = nm
    return out, names

def table_b(p):
    out = {}
    for r in rows(p)[1:]:
        if len(r) >= 3 and r[1].strip().split(" (")[0].upper() in NAME2ST and re.fullmatch(r"[\d.]+", r[2].strip()):
            out[NAME2ST[r[1].strip().split(" (")[0].upper()]] = float(r[2].strip())
    return out

D27 = RAW / "cms-1843-cn-wage-index-tables-fy-2027-final"
D26 = RAW / "cms-1827-f-wage-index-tables-fy-2026-final"
D25 = RAW / "cms-1802-cn-wage-index-tables-fy-2025-correction-notice" / "508 Compliant Files"
A27, CBNAME = table_a(D27 / "FY2027-CMS-1843-CN-WAGE-INDEX-Table-A-508.csv")
B27 = table_b(D27 / "FY2027-CMS-1843-CN-WAGE-INDEX-Table-B-508.csv")
A26, _ = table_a(D26 / "508_Compliant_Version_of_Table A.csv")
B26 = table_b(D26 / "508_Compliant_Version_of_Table B.csv")
A25, _ = table_a(D25 / "FY2025-CMS1802-CN-wageindex-tableA_508.csv")
B25 = table_b(D25 / "FY2025-CMS1802-CN-wageindex-tableB_508.csv")

# FY 2022-2024 tables use the older CBSA delineations. Table A lists each urban county by name;
# a county that is not listed was rural that year. The 5% cap started in FY 2023, so the chain
# starts from the FY 2022 value. Connecticut used its 8 counties then; map those facilities
# from ZIP to 2020 county with the Census ZCTA-county file.
def table_a_old(p):
    cty, val, cb = {}, {}, None
    for r in rows(p)[1:]:
        if len(r) < 3: continue
        if r[0].strip(): cb = r[0].strip()
        if len(r) > 3 and re.fullmatch(r"[\d.]+", r[3].strip()): val[cb] = float(r[3].strip())
        m = re.match(r"(.*),\s*([A-Za-z .]+)$", r[2].strip())
        if m and m.group(2).strip().upper() in NAME2ST:
            cty[(NAME2ST[m.group(2).strip().upper()], norm(m.group(1)))] = cb
    return cty, val
OLD = {}
for fy, d in [(2022, "cms-1746-f-wage-index-tables-fy-2022-final"), (2023, "cms-1765-f-wage-index-tables-fy-2023-final"),
              (2024, "cms-1779-cn-wage-index-tables-fy-2024")]:
    OLD[fy] = (*table_a_old(next((RAW / d).glob("*ableA_508.csv"))), table_b(next((RAW / d).glob("*ableB_508.csv"))))
CTZIP = {}  # ZIP -> 2020 Connecticut county name (largest land overlap)
_best = {}
for r in csv.DictReader(open(RAW / "tab20_zcta520_county20_natl.txt", encoding="utf-8-sig"), delimiter="|"):
    if r["GEOID_COUNTY_20"].startswith("09") and r["GEOID_ZCTA5_20"]:
        z, a = r["GEOID_ZCTA5_20"], int(r["AREALAND_PART"] or 0)
        if a >= _best.get(z, -1): _best[z], CTZIP[z] = a, r["NAMELSAD_COUNTY_20"]

# ---- County -> CBSA (FY 2027 delineations, FIPS-level file from CMS-1843-F)
COUNTY = {}  # (st, normname) -> (fips, cbsa or None)
for r in rows(RAW / "cms-1843-f-wage-index-tables-fy-2027-final/FY2027-CMS-1843-F-WAGE-INDEX-CountyLevel-508.csv")[1:]:
    if len(r) < 6 or not r[0].strip(): continue
    fips, name, st, cbsa, ur = (x.strip() for x in r[:5])
    COUNTY[(st, norm(name))] = (fips, cbsa if ur == "Urban" else None)

# ---- VBP FY 2027
VBP = {}
for r in csv.DictReader(open(RAW / "vbp27.csv", encoding="utf-8-sig")):
    m = r["Incentive Payment Multiplier"].strip()
    VBP[r["CMS Certification Number (CCN)"].strip()] = float(m) if re.fullmatch(r"[\d.]+", m) else None

# ---- ZIP -> Part B locality (Jan 2027)
ZIPLOC = {}
for line in open(RAW / "zl/ZIP5_JAN2027.txt", encoding="latin-1"):
    if len(line) > 14: ZIPLOC[line[2:7]] = line[7:12] + "-" + line[12:14]

def gpci(p):
    out = {}
    for r in rows(p):
        if len(r) >= 7 and r[0].strip().isdigit() and len(r[0].strip()) == 5:
            out[r[0].strip() + "-" + r[2].strip()] = dict(n=r[3].strip().rstrip("*"), st=r[1].strip(),
                g=[float(r[4]), float(r[5]), float(r[6])])
    return out
G27 = gpci(next((RAW).glob("rvu27a*/GPCI2027.csv")))
G26 = gpci(next((RAW).glob("rvu26d*/GPCI2026.csv")))

# ---- Providers
provs, miss_cty, miss_loc = [], [], []
MANUAL = {}  # (st, normname) overrides filled after the first run
for r in csv.DictReader(open(RAW / "provinfo.csv", encoding="utf-8-sig")):
    ccn, st = r["CMS Certification Number (CCN)"].strip(), r["State"].strip()
    key = (st, norm(r["County/Parish"]))
    hit = COUNTY.get(key) or MANUAL.get(key)
    if not hit:
        miss_cty.append((ccn, st, r["County/Parish"])); cbsa = None
    else:
        cbsa = hit[1]
    def wi_for(A, B):
        if cbsa and cbsa in A: return A[cbsa], True
        return B.get(st), False
    zip5 = r["ZIP Code"].strip().zfill(5)
    okey = (st, norm(CTZIP.get(zip5, ""))) if st == "CT" else key
    raw = []
    for fy in (2022, 2023, 2024):
        cty, val, b = OLD[fy]
        ocb = cty.get(okey)
        raw.append(val[ocb] if ocb in val else (None if st == "CT" and not CTZIP.get(zip5) else b.get(st)))
    w25, _ = wi_for(A25, B25)
    w26raw, _ = wi_for(A26, B26)
    w27, urban = wi_for(A27, B27)
    raw += [w25, w26raw]
    final = None  # provider's final wage index, chained with the 5% cap on decreases
    for v in raw:
        if v is None: continue
        final = v if final is None else max(v, round(0.95 * final, 4))
    w26 = final
    w27raw = w27
    capped = False
    if w27 is not None and w26 is not None and w27 < round(0.95 * w26, 4):
        w27, capped = round(0.95 * w26, 4), True
    loc = ZIPLOC.get(zip5)
    if not loc or loc not in G27: miss_loc.append((ccn, zip5, loc))
    provs.append(dict(c=ccn, n=r["Provider Name"].strip(), a=r["Provider Address"].strip(), y=r["City/Town"].strip(),
        s=st, z=zip5, k=r["County/Parish"].strip(), u=1 if urban else 0, cb=cbsa or "", cbn=CBNAME.get(cbsa, STATES.get(st, st) + " rural") if cbsa else (STATES.get(st, st) + " (rural)"),
        w=w27, wr=w27raw, cap=1 if capped else 0, w6=w26, v=VBP.get(ccn, "x"), l=loc or ""))

print("providers", len(provs), "no county match", len(miss_cty), "no locality", len(miss_loc))
print("no VBP row", sum(1 for p in provs if p["v"] == "x"), "VBP row but blank", sum(1 for p in provs if p["v"] is None))
print("capped", sum(p["cap"] for p in provs), "no wage index", sum(1 for p in provs if p["w"] is None))
json.dump(miss_cty, open(OUT / "_miss_county.json", "w"), indent=0)
json.dump(miss_loc, open(OUT / "_miss_loc.json", "w"), indent=0)
# Missing locality: use the nearest ZIP in the same state.
for p in provs:
    if not p["l"] or p["l"] not in G27:
        same = sorted((abs(int(z) - int(p["z"])), loc) for z, loc in ZIPLOC.items() if loc in G27 and G27[loc]["st"] == p["s"])
        p["l"] = same[0][1] if same else ""
areas = sorted({p["cbn"] for p in provs})
AI = {a: i for i, a in enumerate(areas)}
cols = ["c", "n", "a", "y", "s", "z", "k", "u", "cbn", "w", "wr", "cap", "w6", "v", "l"]
rowsout = [[AI[p[k]] if k == "cbn" else (-1 if p[k] == "x" else p[k]) for k in cols] for p in provs]
rowsout.sort(key=lambda r: (r[4], r[1]))
json.dump(dict(cols=cols, areas=areas, rows=rowsout, built=__import__("datetime").date.today().isoformat()),
          open(OUT / "providers.json", "w"), separators=(",", ":"))
json.dump(dict(g27=G27, g26=G26), open(OUT / "gpci.json", "w"), separators=(",", ":"))
