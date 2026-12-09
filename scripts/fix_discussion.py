#!/usr/bin/env python3
"""Post-process data/discussion.json:
- turn raw HTML tables left inside paragraphs (the Recommendation search-string table) into
  structured tables {"at": index, "header": [...], "rows": [[[line, ...], ...], ...]}
- drop paragraphs removed on request (DROP).
Run standalone (python3 scripts/fix_discussion.py) or via build_text_data.py.
"""
import json, re
from html.parser import HTMLParser
from pathlib import Path

DROP = [r"We therefore recommend that the European Union sets baseline definitions"]


class T(HTMLParser):
    def __init__(self):
        super().__init__(); self.header, self.rows, self.cell, self.line = [], [], None, ""
    def handle_starttag(self, tag, a):
        if tag == "tr": self.rows.append([])
        elif tag in ("td", "th"): self.cell, self.line = [], ""
        elif tag in ("p", "br") and self.cell is not None: self.end_line()
    def handle_endtag(self, tag):
        if tag in ("p",) and self.cell is not None: self.end_line()
        elif tag in ("td", "th"):
            self.end_line(); self.rows[-1].append(items(self.cell)); self.cell = None
    def handle_data(self, d):
        if self.cell is not None: self.line += d
    def end_line(self):
        s = " ".join(self.line.split())
        if s: self.cell.append(s)
        self.line = ""


def items(lines):
    """Lines starting with '-' are list items; other lines continue the previous item."""
    out = []
    for i, l in enumerate(lines):
        if l.startswith("-") or not out:
            out.append(l.lstrip("- ").strip())
        else:
            out[-1] += (" § " if re.match(r"\d", l) else ": ") + l
    return out


def fix(disc):
    for sec in disc["cross"]:
        paras, tables = [], []
        for p in sec["paragraphs"]:
            if any(re.search(d, p) for d in DROP): continue
            if p.lstrip().startswith("<table"):
                t = T(); t.feed(p)
                tables.append({"at": len(paras), "header": [c[0] for c in t.rows[0]], "rows": t.rows[1:]})
                continue
            paras.append(p)
        sec["paragraphs"] = paras
        if tables: sec["tables"] = tables
        else: sec.pop("tables", None) if "tables" in sec and not sec["tables"] else None
    return disc


if __name__ == "__main__":
    f = Path(__file__).resolve().parent.parent / "data" / "discussion.json"
    d = json.loads(f.read_text(encoding="utf-8"))
    f.write_text(json.dumps(fix(d), ensure_ascii=False, indent=1), encoding="utf-8")
    for s in d["cross"]:
        for t in s.get("tables", []): print(s["heading"], t["at"], t["header"]); [print("  ", r) for r in t["rows"]]
