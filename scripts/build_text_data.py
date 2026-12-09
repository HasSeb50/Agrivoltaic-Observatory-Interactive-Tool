#!/usr/bin/env python3
"""Extract the narrative parts of the report (deep-dives, discussion,
references) from the pandoc GitHub-markdown conversion into JSON.

Run:  python3 scripts/build_text_data.py
Input : scripts/report.gfm.md   (pandoc -t gfm --wrap=none Report.docx)
Output: data/sections.json, data/discussion.json, data/references.json
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "scripts" / "report.gfm.md"
OUT = ROOT / "data"
lines = SRC.read_text(encoding="utf-8").split("\n")

# ---------- helpers ----------
FOOTNOTES = {}
for l in lines:
    m = re.match(r"\[\^(\d+)\]:\s*(.*)", l)
    if m:
        FOOTNOTES[m.group(1)] = m.group(2)


def clean(t: str) -> str:
    t = re.sub(r"<span[^>]*></span>", "", t)
    t = re.sub(r"<img[^>]*/>", "", t)
    t = re.sub(r"\[\^(\d+)\]", lambda m: f" [note: {FOOTNOTES.get(m.group(1), '')}]", t)
    t = t.replace("\\[", "[").replace("\\]", "]").replace("\\|", "|")
    t = t.replace("Claud.", "Claude.")  # typo in the source report
    t = t.replace("\\<", "<").replace("\\>", ">").replace("\\*", "*")
    t = re.sub(r"\*\*+", "", t)            # bold markers (incl. stray ones)
    t = re.sub(r"(?<!\w)\*([^*\n]+)\*(?!\w)", r"\1", t)  # italics
    t = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1", t)
    t = t.replace("  \n", " ").replace("\\\n", " ")
    t = re.sub(r"[ \t]+", " ", t).strip()
    return t


def paragraphs(block):
    """Split a list of lines into paragraphs; keep bullets; drop tables/figures."""
    out, buf = [], []
    def flush():
        if buf:
            txt = clean(" ".join(buf))
            if txt:
                out.append(txt)
            buf.clear()
    for l in block:
        s = l.strip()
        if not s:
            flush(); continue
        if s.startswith("|") or s.startswith("<img") or re.match(r"^(Table|Figure) \d", clean(s)):
            flush(); continue
        if s.startswith("[^"):
            continue
        if s.startswith("- "):
            flush(); buf.append(s[2:]); flush(); continue
        buf.append(s.rstrip("\\"))
    flush()
    return out


AREA_MAP = {
    "legal definitions": "legal-definition",
    "renewable ambitions": "renewable-ambitions",
    "subsidy eligibility": "subsidy-eligibility",
    "cap eligibility": "subsidy-eligibility",
    "apv support subsidy": "subsidy-eligibility",
    "development to watch": "subsidy-eligibility",
    "technical requirements": "technical",
    "agronomic requirements": "agronomic",
    "permitting": "permitting",
    "energy market": "energy-market",
    "enforcement": "enforcement",
    "monitoring": "enforcement",
}

COUNTRY_START = [
    ("AT", r"^### 3\.3\.1 Austria"),
    ("CZ", r"^### 3\.3\.2 Czechia"),
    ("FR", r"^### 3\.3\.3 France"),
    ("DE", r"\*\*3\.3\.4 Germany\*\*"),
    ("ES", r"^### Spain"),
]
idx = {}
for code, pat in COUNTRY_START:
    for i, l in enumerate(lines):
        if re.search(pat, l):
            idx[code] = i; break
    else:
        sys.exit(f"country start not found: {code}")
disc_start = next(i for i, l in enumerate(lines) if l.startswith("# **Discussion**"))
order = ["AT", "CZ", "FR", "DE", "ES"]
bounds = {c: (idx[c], idx[order[k + 1]] if k < 4 else disc_start) for k, c in enumerate(order)}

# ---------- deep-dive sections ----------
sections = []
for c in order:
    s, e = bounds[c]
    cur = None
    for l in lines[s:e]:
        m = re.match(r"^(#{4,5}) (.*)", l)
        if m:
            name = clean(m.group(2)).strip()
            key = name.lower()
            if key not in AREA_MAP:
                sys.exit(f"unknown heading {name}")
            cur = {"country": c, "area": AREA_MAP[key], "heading": name, "lines": []}
            sections.append(cur)
        elif cur is not None:
            cur["lines"].append(l)
for sct in sections:
    sct["paragraphs"] = paragraphs(sct.pop("lines"))
sections = [s for s in sections if s["paragraphs"]]
for n, s in enumerate(sections):
    s["id"] = f"{s['country'].lower()}-{s['area']}-{n:02d}"
(OUT / "sections.json").write_text(json.dumps(sections, ensure_ascii=False, indent=1), encoding="utf-8")

# ---------- discussion ----------
disc = {"countries": {}, "cross": []}
cur = None
end_disc = next(i for i, l in enumerate(lines) if l.startswith("**References**"))
buf_head = None
blocks = []  # (level, heading, lines)
for l in lines[disc_start:end_disc]:
    m = re.match(r"^(#{1,3}) (.*)", l)
    if m:
        blocks.append([len(m.group(1)), clean(m.group(2)), []])
    elif blocks:
        blocks[-1][2].append(l)
C = {"Austria": "AT", "Czechia": "CZ", "France": "FR", "Germany": "DE", "Spain": "ES"}
for lvl, head, body in blocks:
    paras = paragraphs(body)
    if not paras:
        continue
    m = re.match(r"4\.1\.\d (\w+)", head)
    if m and m.group(1) in C:
        disc["countries"][C[m.group(1)]] = paras
    else:
        disc["cross"].append({"heading": re.sub(r"^\d+(\.\d+)*\s*", "", head), "paragraphs": paras})
# Recommendation section contains a large table: paragraphs() already drops table rows.
sys.path.insert(0, str(ROOT / "scripts")); from fix_discussion import fix; fix(disc)  # tables + removed paragraphs
(OUT / "discussion.json").write_text(json.dumps(disc, ensure_ascii=False, indent=1), encoding="utf-8")

# ---------- references ----------
rs = next(i for i, l in enumerate(lines) if l.startswith("**References**"))
re_end = next(i for i, l in enumerate(lines) if l.startswith("# **Appendices**"))
raw_refs, buf = [], []
for l in lines[rs + 1:re_end] + [""]:
    if l.strip():
        buf.append(l.strip())
    elif buf:
        raw_refs.append(" ".join(buf))
        buf = []
# merge fragments: bare-URL paragraphs and URL pieces broken across paragraphs
merged = []
for raw in raw_refs:
    is_bare_url = bool(re.fullmatch(r"<https?://[^>]+>", raw))
    prev = merged[-1] if merged else ""
    url_cont = prev.rstrip().endswith("-") and re.match(r"^[a-z0-9/_.\-]+$", raw)
    if is_bare_url:
        merged[-1] = prev + " " + raw
    elif url_cont:
        merged[-1] = prev + raw
    else:
        merged.append(raw)
refs = []
for raw in merged:
    if True:
        urls = re.findall(r"\((https?://[^)\s]+)\)", raw) or re.findall(r"<(https?://[^>]+)>", raw)
        if not urls:
            m = re.search(r"\]\(([^)\s]+)\)", raw)
            if m:
                u = m.group(1)
                urls = [u if u.startswith("http") else "https://" + u]
            else:
                m = re.search(r"\[(\w[\w.\-/]*\.[a-z]{2,}/[^\]\s]*)\]", raw)  # bare domain text
                if m:
                    urls = ["https://" + m.group(1)]
                else:
                    m = re.search(r"(https?://[^\s<>)\]]+)", raw)
                    if m:
                        urls = [m.group(1)]
        text = clean(raw)
        text = re.sub(r"<?https?://[^\s<>]+>?", "", text).strip()
        text = re.sub(r"\s+\.$", ".", text)
        refs.append({"text": text, "url": urls[0] if urls else None})
for n, r in enumerate(refs, 1):
    r["id"] = f"ref-{n:03d}"


def norm(t):
    t = t.lower().replace("’", "'")
    t = re.sub(r"[^\w\s']", " ", t)
    return re.sub(r"\s+", " ", t).strip()


country_text = {c: norm(" ".join(p for s in sections if s["country"] == c for p in s["paragraphs"])) for c in order}
for r in refs:
    lead = re.split(r"\s\(\d{4}|\s\(n\.d\.|\.\s\(|\(\d{4}", r["text"])[0]
    words = norm(lead).split()
    key = " ".join(words[:3]) if words else ""
    m = re.match(r"^([A-ZÀ-Ý][\w'\u00c0-\u017f\- ]+?), [A-Z]\.", r["text"])  # "Surname, I." author style
    if m:
        key = norm(m.group(1))
    r["cited_in"] = [c for c in order if key and key in country_text[c]]
(OUT / "references.json").write_text(json.dumps(refs, ensure_ascii=False, indent=1), encoding="utf-8")

print(f"sections: {len(sections)}  paragraphs: {sum(len(s['paragraphs']) for s in sections)}")
print(f"discussion countries: {sorted(disc['countries'])}  cross: {[c['heading'] for c in disc['cross']]}")
print(f"references: {len(refs)}  with url: {sum(1 for r in refs if r['url'])}  matched to a country: {sum(1 for r in refs if r['cited_in'])}")
