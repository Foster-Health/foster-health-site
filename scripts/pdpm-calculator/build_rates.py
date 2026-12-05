"""PDPM and Part B tables for the calculator. Usage: python3 -I build_rates.py RAW_DIR OUT_DIR RATES_JSON"""
import csv, json, sys
from pathlib import Path
RAW, OUT, FIX = Path(sys.argv[1]), Path(sys.argv[2]), json.load(open(sys.argv[3]))

NURS = ["ES3","ES2","ES1","HDE2","HDE1","HBC2","HBC1","LDE2","LDE1","LBC2","LBC1","CDE2","CDE1","CBC2","CA2","CBC1",
        "CA1","BAB2","BAB1","PDE2","PDE1","PBC2","PA2","PBC1","PA1"]
C = FIX["case_mix_indexes_json"]
pdpm = dict(
    fy27=dict(ls=0.72, rates=FIX["component_rates_json"], source="CMS-1843-F as corrected by CMS-1843-CN (91 FR 61782, Sept 30, 2026)"),
    fy26=dict(ls=0.719, rates=dict(
        urban=dict(pt=75.73, ot=70.49, slp=28.28, nursing=132.00, nta=99.59, non_case_mix=118.21),
        rural=dict(pt=86.33, ot=79.29, slp=35.63, nursing=126.12, nta=95.15, non_case_mix=120.40)),
        source="CMS-1827-F (90 FR 37310, Aug 4, 2025)"),
    cmi=dict(pt={k[1]: v for k, v in C["pt"].items()}, ot={k[1]: v for k, v in C["ot"].items()},
             slp={k[1]: v for k, v in C["slp"].items()}, nta={k[1]: v for k, v in C["nta"].items()},
             nursing=[[g, chr(65 + i), C["nursing"][g]] for i, g in enumerate(NURS)]),
)
json.dump(pdpm, open(OUT / "pdpm.json", "w"), indent=1)

# Plain-language labels written by Foster (not CPT descriptors).
LABEL = {
 "90901":"Biofeedback training","90912":"Pelvic floor biofeedback, first 15 min","90913":"Pelvic floor biofeedback, each added 15 min",
 "92507":"Speech, language or voice treatment, individual","92508":"Speech, language or voice treatment, group",
 "92520":"Laryngeal function studies","92521":"Speech fluency evaluation","92522":"Speech sound production evaluation",
 "92523":"Speech sound and language evaluation","92524":"Voice and resonance analysis","92526":"Swallowing and oral function treatment",
 "92597":"Voice prosthetic evaluation","92607":"Speech-generating device evaluation, first hour","92608":"Speech-generating device evaluation, each added 30 min",
 "92609":"Speech-generating device therapy","92610":"Clinical swallow evaluation","92611":"Video fluoroscopic swallow study",
 "92612":"Endoscopic swallow study (FEES)","92614":"Laryngeal sensory test by endoscope","92616":"FEES with laryngeal sensory test",
 "92654":"Fluency treatment, first 30 min","92655":"Fluency treatment, each added 15 min",
 "92656":"Speech sound treatment, first 30 min","92657":"Speech sound treatment, each added 15 min",
 "92658":"Language treatment, first 30 min","92659":"Language treatment, each added 15 min",
 "92660":"Speech sound and language treatment, first 30 min","92661":"Speech sound and language treatment, each added 15 min",
 "92662":"Voice, airway or resonance treatment, first 30 min","92663":"Voice, airway or resonance treatment, each added 15 min",
 "95851":"Range of motion measurement (not hand)","95852":"Range of motion measurement, hand","95992":"Canalith repositioning",
 "96105":"Aphasia assessment","96125":"Standardized cognitive testing","97010":"Hot or cold packs","97012":"Mechanical traction",
 "97016":"Vasopneumatic device","97018":"Paraffin bath","97022":"Whirlpool","97024":"Diathermy","97026":"Infrared",
 "97028":"Ultraviolet","97032":"Electrical stimulation, attended, each 15 min","97033":"Iontophoresis, each 15 min",
 "97034":"Contrast baths, each 15 min","97035":"Ultrasound, each 15 min","97036":"Hubbard tank, each 15 min",
 "97110":"Therapeutic exercise, each 15 min","97112":"Neuromuscular re-education, each 15 min","97113":"Aquatic therapy, each 15 min",
 "97116":"Gait training, each 15 min","97124":"Massage, each 15 min","97129":"Cognitive function intervention, first 15 min",
 "97130":"Cognitive function intervention, each added 15 min","97140":"Manual therapy, each 15 min","97150":"Group therapy",
 "97161":"PT evaluation, low complexity","97162":"PT evaluation, moderate complexity","97163":"PT evaluation, high complexity",
 "97164":"PT re-evaluation","97165":"OT evaluation, low complexity","97166":"OT evaluation, moderate complexity",
 "97167":"OT evaluation, high complexity","97168":"OT re-evaluation","97530":"Therapeutic activities, each 15 min",
 "97533":"Sensory integration, each 15 min","97535":"Self-care and home management training, each 15 min",
 "97537":"Community or work reintegration, each 15 min","97542":"Wheelchair management training, each 15 min",
 "97550":"Caregiver training, first 30 min","97551":"Caregiver training, each added 15 min","97552":"Group caregiver training",
 "97597":"Selective wound debridement, first 20 sq cm","97598":"Selective wound debridement, each added 20 sq cm",
 "97605":"Negative pressure wound therapy (DME), 50 sq cm or less","97606":"Negative pressure wound therapy (DME), over 50 sq cm",
 "97607":"Negative pressure wound therapy (disposable), 50 sq cm or less","97608":"Negative pressure wound therapy (disposable), over 50 sq cm",
 "97610":"Low-frequency ultrasound wound therapy","97750":"Physical performance test, each 15 min",
 "97755":"Assistive technology assessment, each 15 min","97760":"Orthotic management and training, first encounter, each 15 min",
 "97761":"Prosthetic training, first encounter, each 15 min","97763":"Orthotic or prosthetic management, later encounter, each 15 min",
 "98966":"Phone assessment by therapist, 5-10 min","98967":"Phone assessment by therapist, 11-20 min","98968":"Phone assessment by therapist, 21-30 min",
 "98970":"Online digital assessment by therapist, 5-10 min","98971":"Online digital assessment by therapist, 11-20 min",
 "98972":"Online digital assessment by therapist, 21 min or more","98975":"Remote therapeutic monitoring set-up and education",
 "98976":"Remote monitoring device, respiratory, 16-30 days","98977":"Remote monitoring device, musculoskeletal, 16-30 days",
 "98979":"Remote monitoring treatment management, first 10 min","98980":"Remote monitoring treatment management, first 20 min",
 "98981":"Remote monitoring treatment management, each added 20 min","98984":"Remote monitoring device, respiratory, 2-15 days",
 "98985":"Remote monitoring device, musculoskeletal, 2-15 days","G0281":"Electrical stimulation, unattended, wound care",
 "G0283":"Electrical stimulation, unattended, not wound care","G0329":"Electromagnetic therapy for ulcers",
 "G0451":"Developmental test interpretation and report","G0541":"Caregiver training without patient, first 30 min",
 "G0542":"Caregiver training without patient, each added 15 min","G0543":"Group caregiver training without patient",
 "G2250":"Review of patient-submitted images","G2251":"Brief virtual check-in, 5-10 min",
}

def load(p):
    return {x[0]: x for x in csv.reader(open(p, encoding="latin-1")) if x and not x[1] and len(x[0]) == 5}
R27 = load(next(RAW.glob("rvu27a*/PPRRVU2027_Jan.csv")))
R26 = load(next(RAW.glob("rvu26d*/PPRRVU2026_Oct_nonQPP.csv")))
def rv(x):
    if not x or x[3] != "A": return None
    return [float(x[5]), float(x[6]), float(x[10]), 1 if x[18].strip() == "5" else 0]
codes = []
for c, lab in LABEL.items():
    a, b = rv(R27.get(c)), rv(R26.get(c))
    if a or b: codes.append(dict(c=c, d=lab, r27=a, r26=b))
missing = [c for c in LABEL if not any(x["c"] == c for x in codes)]
partb = dict(cf27=32.6286, cf26=33.4009, codes=codes,
    note="Non-facility rates, non-qualifying APM conversion factor. MPPR: 50% of practice expense for each added therapy service in a day.")
json.dump(partb, open(OUT / "partb.json", "w"), separators=(",", ":"))
print("pdpm ok; partb codes", len(codes), "skipped (not active status A)", missing)
