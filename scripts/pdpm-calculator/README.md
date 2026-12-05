# PDPM rate calculator data

The page `/pdpm-rate-calculator` reads four JSON files in `data/pdpm-2027/`. The scripts in this folder build them from public CMS files.

## Sources

| File | Source |
| --- | --- |
| `provinfo.csv` | CMS Provider Data Catalog, Nursing Homes, Provider Information (dataset `4pq5-n9py`) |
| `vbp27.csv` | CMS Provider Data Catalog, FY 2027 SNF VBP Facility-Level Dataset (dataset `284v-j9fz`) |
| `cms-1843-cn-wage-index-tables-fy-2027-final/` | CMS SNF PPS wage index page, CMS-1843-CN tables (corrected) |
| `cms-1843-f-wage-index-tables-fy-2027-final/` | Same page, CMS-1843-F tables. Only the county-level file is used, for county to CBSA. |
| `cms-1827-f-wage-index-tables-fy-2026-final/`, `cms-1802-cn-wage-index-tables-fy-2025-correction-notice/` | Prior-year wage index tables, for the 5% cap |
| `cms-1746-f-wage-index-tables-fy-2022-final/`, `cms-1765-f-wage-index-tables-fy-2023-final/`, `cms-1779-cn-wage-index-tables-fy-2024/` | FY 2022 to FY 2024 tables (older CBSA delineations), for the 5% cap chain. Unzip each CMS file into a folder with this name. |
| `tab20_zcta520_county20_natl.txt` | Census 2020 ZCTA to county relationship file. Used only to find the pre-2025 county of Connecticut facilities. |
| `rvu27a-*/`, `rvu26d-*/` | CMS PFS relative value files RVU27A and RVU26D (RVUs and GPCIs) |
| `zl/ZIP5_JAN2027.txt` | CMS ZIP code to carrier locality file |
| `2026-therapy-code-list-dispositions/` | CMS therapy code list (codes only; the page uses its own plain labels) |

National FY 2027 rates and CMIs are from the FY 2027 SNF PPS final rule (CMS-1843-F) as corrected by CMS-1843-CN (91 FR 61782). `build_rates.py` reads them from a JSON file (`RATES_JSON`) with `component_rates_json` (urban and rural rates) and `case_mix_indexes_json` (CMI by group). The values it wrote are in `data/pdpm-2027/pdpm.json`. FY 2026 national rates are in `build_rates.py` (CMS-1827-F).

## Rebuild

1. Download the files above into one folder (`RAW`), with the folder names shown.
2. Run:

```bash
python3 -I scripts/pdpm-calculator/build.py RAW data/pdpm-2027
python3 -I scripts/pdpm-calculator/build_rates.py RAW data/pdpm-2027 RATES_JSON
rm data/pdpm-2027/_miss_*.json
```

`build.py` prints how many facilities did not match a county or a Part B locality. On 2026-12-05: 1 county miss (Guam, which uses the Guam value in Table B) and 1 locality miss (filled from the nearest ZIP in the same state).

## Method notes

- Wage index: county of the facility to FY 2027 CBSA; urban CBSA value from Table A, otherwise the state rural value from Table B. CMS's 5% cap on decreases started in FY 2023. The script starts from the FY 2022 value and applies the cap each year through FY 2027. FY 2022 to FY 2024 use the older delineations: a county not listed in that year's Table A was rural. A facility whose county left a high-wage CBSA in FY 2025 (for example, Pike County, PA left Newark) keeps a value that falls 5% a year.
- A facility with no FY 2027 VBP row uses a multiplier of 1.0.
- Part B: non-facility payment = (work RVU x PW GPCI + PE RVU x PE GPCI + MP RVU x MP GPCI) x conversion factor. MPPR halves the PE term for codes with multiple procedure indicator 5.
