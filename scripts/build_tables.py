#!/usr/bin/env python3
"""Extract the report's tables (per-country requirement tables and the Spanish
aid table) into data/tables.json.

Run:  python3 scripts/build_tables.py [path/to/report.gfm.md]
Input : report.gfm.md  (pandoc -t gfm --wrap=none Report.docx), default scripts/report.gfm.md
Output: data/tables.json
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "scripts" / "report.gfm.md"
lines = SRC.read_text(encoding="utf-8").split("\n")


def cell(t):
    t = t.strip().replace("\\<", "<").replace("\\>", ">").replace("\\*", "*").replace("\\|", "|")
    if t.startswith("**") and t.endswith("**") and len(t) > 4:
        t = t[2:-2]
    return re.sub(r"\s+", " ", t).strip()


def caption(text):
    t = text.strip().replace("\\*", "*")
    t = re.sub(r"^\*(?=Table)|(?<=\.)\*$", "", t).strip()
    parts = re.split(r"\s+(?=\*{1,2}\s*[=A-Za-z])", t)
    return parts[0].strip(), [p.strip() for p in parts[1:]]


def find_caption(country_name):
    for l in lines:
        if re.match(r"\*?Table \d", l.strip()) and country_name in l and "APV installations" in l:
            return caption(l)
    return None, []


tables, i = [], 0
while i < len(lines):
    if lines[i].startswith("|") and (i == 0 or not lines[i - 1].startswith("|")):
        j = i
        while j < len(lines) and lines[j].startswith("|"):
            j += 1
        rows = [[cell(c) for c in l.strip().strip("|").split("|")] for l in lines[i:j]]
        rows = [r for r in rows if not all(re.fullmatch(r"-+", c) for c in r)]
        tables.append(rows)
        i = j
    else:
        i += 1

countries = ["Austria", "Czechia", "France", "Germany", "Spain"]
codes = ["AT", "CZ", "FR", "DE", "ES"]
out = []
syn = [t for t in tables if t[0][0] == "Requirement"]
assert len(syn) == 5, len(syn)
for code, name, t in zip(codes, countries, syn):
    cap, notes = find_caption(name)
    out.append({"id": f"table-{code.lower()}-requirements", "country": code, "kind": "requirements",
                "caption": cap, "notes": notes, "header": t[0], "rows": t[1:]})
aid = next(t for t in tables if t[0][0].startswith("Photovoltaic generation"))
cap = next(l for l in lines if l.startswith("Table 8"))
out.append({"id": "table-es-aid", "country": "ES", "kind": "aid", "area": "subsidy-eligibility",
            "caption": re.sub(r"^Table 8\s*:?\s*", "Table 8: ", cap).strip(), "notes": [], "header": aid[0], "rows": aid[1:]})
(ROOT / "data" / "tables.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
for t in out:
    print(t["id"], len(t["rows"]), "rows |", t["caption"], t["notes"])
