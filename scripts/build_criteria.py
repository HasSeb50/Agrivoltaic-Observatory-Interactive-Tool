#!/usr/bin/env python3
"""Background text per matrix criterion and country (the "ACT Criteria" document).

Run:  pandoc -t gfm --wrap=none ACT_Criteria.docx -o criteria.md
      python3 scripts/build_criteria.py criteria.md
Output: data/criteria_context.json
  { "<matrix row id>": { "AT": { "text": "...", "sources": [ {"cite": "...", "ref": "ref-019"|null} ] }, ... } }
In-text citations (in parentheses) are matched to entries in data/references.json where possible.
"""
import json, re, sys, unicodedata
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
matrix = json.loads((ROOT / "data" / "matrix.json").read_text(encoding="utf-8"))
refs = json.loads((ROOT / "data" / "references.json").read_text(encoding="utf-8"))
CODES = ["AT", "CZ", "FR", "DE", "ES"]

# document row label -> matrix row id, where the wording differs
ALIAS = {"national subsidy eligibility": "national_agri_subsidy", "land lost to infrastructure": "land_loss_infrastructure"}
# citations whose wording does not match the reference list automatically
CITE_REF = [(r"elektřiny, 2026", "ref-058"), (r"DIN Media Standards|DIN SPEC 91434", "ref-018"), (r"Loi n° 2023-175", "ref-033"), (r"334/1992.*fondu, 2024", "ref-055"), (r"334/1992", "ref-056"), (r"283/2021", "ref-044"), (r"TED/765/2024", "ref-040"), (r"RES\+", "ref-053"), (r"916/2025", "ref-046")]


# Full sentence shown instead of a bare "No." in the document (per criterion)
# Sources added on request that the background document does not cite: (rowId, country) -> [(cite, ref id)]
# Text replaced on request (rowId, country) -> new text; sources are still taken from the document.
TEXT_OVERRIDE = {
    ("responsible_entity", "FR"): "France has a permitting framework for APV which has been introduced by the law on accelerating renewable energy production (Loi n° 2023-175, 2023, art. 54) and detailed in a decree and an implementing order (Arrêté du 5 juillet 2024, 2024; Décret n° 2024-318, 2024).\n\nThe departmental commission for the preservation of natural, agricultural and forest areas (CDPENAF) must first give a binding opinion, and if they reject it, the prefect also has to refuse the project. Afterwards, APV installations are authorised by the prefect (the national government's representative in the department). Finally, a building permit must be applied for from the local municipality.",
    ("module_height", "ES"): "For RENOINN grants, Orden TED/765/2024 defines three subprograms by structure height. These are: interspersed with the crop, raised 2–4m over the crop, and raised more than 4m above the crop.\n\nThese heights are measured from the base of the agricultural surface to the lower panel edge, or to the rotation axis for trackers.",
}

# Cells rewritten on request, with in-text citations: replaces the document's cell before sources are extracted.
REWRITE = {
    ("approved_crops", "CZ"): "Solar panels can only be placed on specific types of agricultural land with specific agricultural land-use categories, which are vineyards, hopyards, tree nurseries, container-grown crops, or truffle areas (Vyhláška č. 425/2024 Sb. Vyhláška o agrovoltaické výrobně elektřiny, 2024, § 2).\n\nAn amendment effective 1 December 2026 also allows APV installations on standard arable land if the land has recently been used to grow certain high-labour crops. In the three subsidy periods preceding the start of the APV project, at least 90% of the land area intended for the installation must have received agricultural subsidies for growing crops classified as very high labour intensity or crop species with high labour intensity. This requirement must be maintained throughout the lifetime of the APV installation (Vyhláška o agrovoltaické výrobně elektřiny, 2026).",
    ("apv_support_subsidy", "CZ"): "Investment support was introduced specifically for APV through RES+ Call No. 6/2025. It applied to APV plants with a minimum capacity of 10 kWp and a maximum capacity of 1 MWp. The grants contributed up to 30% of the eligible project expenses and had a total budget of CZK 100 million.\n\nApplications closed on 30 November 2026. As of December 2026, no subsequent dedicated agrivoltaics funding call has been officially confirmed (Výzva RES+ č. 6/2025 – Agrofotovoltaické elektrárny, 2025).",
    ("national_agri_subsidy", "DE"): "National agricultural financial support is paid for the first 20 years after an APV system is commissioned (Fraunhofer Institute for Solar Energy Systems ISE, et al., 2024).\n\nThe report does not name the law that provides this support; this entry rests on the Fraunhofer ISE agrivoltaics guide.",
    ("panel_coverage", "DE"): "No.",  # the 2.5 ha limit decides the permit route, so it is listed under Permitting (responsible entity)
    ("responsible_entity", "DE"): "The national government oversees establishing the EEG and the Baugesetzbuch (BauGB), and defining the eligibility of APV for agricultural direct payments, which is organized through the GAPDZV. The regional government determines if construction projects need a building permit and are responsible for enforcing the regulations relating to environment and spatial planning (Administrative Authorization Process, n.d.). The municipal government determine if certain land is allowed to be used for APV, which they do through development plans.\n\nThe permit route depends on the size of the installation. An APV installation of up to 2.5 ha (25,000 m²) that is functionally and spatially connected to a farm only needs a building permit (Baugesetzbuch [BauGB], 2023, §35). For larger installations, the municipality must first amend the development plan (Bebauungsplan).",
    ("agro_land_area", "DE"): "For category I systems (elevated, with farming under the panels), at most 10% of the land may be lost to agricultural use. For category II systems (ground-level, with farming between the rows), the limit is 15% (DIN Media Standards Solutions, n.d.).\n\nThe GAPDZV applies the 15% limit for CAP purposes: the remaining 85% of the area is eligible for CAP direct payments (GAP-Direktzahlungen-Verordnung [GAPDZV], 2022, §12).",
}

# Source labels shown in the windows, replaced where the reference itself was changed on request.
CITE_LABEL = {"DIN Media Standards Solutions, n.d.": "DIN SPEC 91434:2021-05 (copy hosted by LAVES Niedersachsen)"}

EXTRA_SOURCES = {
    ("cap_eligibility", "DE"): [("GAP-Direktzahlungen-Verordnung (GAPDZV), 2022", "ref-051")],
}

NO_TEXT = {
    "national_agri_subsidy": "There is no national-level agricultural subsidy for which APV systems are eligible.",
    "land_loss_infrastructure": "There is no national-level maximum for the amount of land that may be used for APV infrastructure.",
    "energy_output": "There is no national-level minimum or maximum energy output defined for APV systems.",
    "panel_coverage": "There is no national-level limit on the proportion of land that may be covered with APV panels.",
    "agro_land_area": "There is no national-level minimum percentage of land that must be used for agriculture.",
    "yield_loss": "There is no national-level limit on how much agricultural yield may be lost due to an APV installation.",
    "approved_crops": "There is no national-level list of crops that are or are not allowed under APV systems.",
    "decommissioning": "There are no national-level legal obligations for APV developers regarding decommissioning and site restoration.",
    "monitoring": "There is no national-level mechanism for monitoring compliance with APV regulations.",
    "penalties": "There are no national-level penalties defined for non-compliance with APV regulations.",
    "renewable_share": "There is no national-level renewable energy share target.",
    "solar_generation": "There is no national-level solar energy generation target.",
    "cap_eligibility": "There is no national-level provision making APV systems eligible for CAP subsidies.",
    "apv_support_subsidy": "There is no national-level support subsidy for APV systems.",
    "legal_definition": "There is no national-level legal definition of agrivoltaics.",
    "module_height": "There is no national-level requirement for module height.",
    "land_use_restrictions": "There are no national-level land use restrictions for APV systems.",
}


class Table(HTMLParser):
    def __init__(self):
        super().__init__(); self.rows, self.row, self.cell = [], None, None
    def handle_starttag(self, t, a):
        if t == "tr": self.row = []
        elif t in ("td", "th"): self.cell = []
        elif t == "p" and self.cell: self.cell.append("\n\n")
    def handle_endtag(self, t):
        if t in ("td", "th"): self.row.append(re.sub(r"[ \t]+", " ", "".join(self.cell)).strip()); self.cell = None
        elif t == "tr": self.rows.append(self.row)
    def handle_data(self, d):
        if self.cell is not None: self.cell.append(d)


def words(s):
    return re.sub(r"[^a-z0-9§ ]+", " ", unicodedata.normalize("NFKD", s.lower()).encode("ascii", "ignore").decode()).split()


def citations(text):
    """Top-level parenthetical groups that look like citations (contain a year, § or article)."""
    out, depth, start = [], 0, None
    for i, ch in enumerate(text):
        if ch == "(":
            if depth == 0: start = i
            depth += 1
        elif ch == ")" and depth:
            depth -= 1
            if depth == 0: out.append(text[start + 1:i])
    return [g for g in out if re.search(r"\b(19|20)\d{2}[a-z]?\b|n\.d\.|§|art\.|Section", g)]


def strip_citations(text):
    """Remove in-text citation brackets (they are listed under Sources instead) and tidy the spacing."""
    for g in citations(text):
        text = text.replace("(" + g + ")", "")
    text = re.sub(r"\s*\(\d\)", "", text)                  # bare footnote markers such as (3)
    text = re.sub(r"[ \t]+([.,;:])", r"\1", text)        # "word (cite)." -> "word."
    text = re.sub(r"([.!?])\s*\.", r"\1", text)           # ". (cite)." -> "."
    text = re.sub(r"[ \t]{2,}", " ", text)
    return "\n\n".join(p.strip() for p in text.split("\n\n"))


def ref_for(part):
    for pat, rid in CITE_REF:
        if re.search(pat, part): return rid
    name = re.split(r",\s*(?:\(?\d{4}|n\.d\.)|\s\(\d{4}", part)[0]
    w = [x for x in words(name) if len(x) > 2 and not x.isdigit()][:4]
    if not w: return None
    nums = re.findall(r"(?<![A-Za-z0-9])\d+[-/]\d+", part)  # law numbers such as 2026-76 or 425/2024 must match exactly (not article numbers like R314-118)
    year = re.search(r"\b(19|20)\d{2}\b", re.sub(r"\d+[-/]\d+", "", part))
    cands = [r for r in refs if all(x in set(words(r["text"])) for x in w) and all(n in r["text"] for n in nums)]
    dated = [r for r in cands if year and year.group(0) in r["text"]]  # prefer the same year: MITECO 2025 is not MITECO 2024
    if dated: return dated[0]["id"]
    if cands: return cands[0]["id"]
    return None


t = Table(); t.feed(Path(sys.argv[1]).read_text(encoding="utf-8"))
by_label = {r["label"].lower(): r["id"] for r in matrix["rows"]}
out, skipped = {}, []
for row in t.rows:
    if not row or row[0] == "Criteria": continue
    rid = ALIAS.get(row[0].lower()) or by_label.get(row[0].lower())
    if not rid: skipped.append(row[0]); continue
    out[rid] = {}
    for code, text in zip(CODES, row[1:]):
        text = text.replace("((", "(")  # typo in the background document
        text = REWRITE.get((rid, code), text)
        srcs, seen = [], set()
        for g in citations(text):
            for part in re.split(r";\s*", g):
                part = part.strip()
                if part and part not in seen:
                    seen.add(part); srcs.append({"cite": CITE_LABEL.get(part, part), "ref": ref_for(part)})
        if re.fullmatch(r"No\.?", text.strip()):
            if rid not in NO_TEXT: raise SystemExit(f"Add a sentence for {rid} to NO_TEXT")
            out[rid][code] = {"text": NO_TEXT[rid], "sources": srcs, "none": True}  # "none": no rule exists, so no source is expected
            continue
        srcs += [{"cite": c, "ref": r} for c, r in EXTRA_SOURCES.get((rid, code), [])]
        out[rid][code] = {"text": strip_citations(TEXT_OVERRIDE.get((rid, code)) or text), "sources": srcs}

(ROOT / "data" / "criteria_context.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print("criteria:", len(out), "skipped (not in matrix):", skipped)
for rid, cs in out.items():
    for c, v in cs.items():
        for s in v["sources"]:
            print(f"  {rid}/{c}: {s['cite'][:60]!r} -> {s['ref']}")
