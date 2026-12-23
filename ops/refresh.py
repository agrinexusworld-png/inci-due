#!/usr/bin/env python3
"""Fetch the official CosIng Annex II to VI exports, refuse anything suspicious, report what changed.

Exit codes: 0 no change, 10 changed (files replaced, changes.md written), 1 refused or failed.
"""
import csv, io, sys, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import state

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
URL = "https://api.tech.ec.europa.eu/cosing20/1.0/api/annexes/{}/export-csv"
WIDTH = {"II": 11, "III": 16, "IV": 17, "V": 16, "VI": 16}


def rows_of(text, annex):
    rows = list(csv.reader(io.StringIO(text.lstrip("\ufeff"))))
    if (rows[1][0] if len(rows) > 1 and rows[1] else "") != f"ANNEX {annex}":
        raise ValueError("not the expected annex")
    start = next(i for i, r in enumerate(rows) if r and r[0] == "Reference Number")
    body = [r for r in rows[start + 1:] if r]
    bad = [r for r in body if len(r) != WIDTH[annex]]
    if bad:
        raise ValueError(f"{len(bad)} rows have a new layout")
    out = {}
    for r in body:
        out.setdefault(r[0], []).append([" ".join(c.split()) for c in r])   # line breaks vary between downloads
    return out


def compare(old, new):
    """Return (added, removed, changed) reference numbers. A big shrink means a broken download."""
    if len(new) < 0.98 * len(old):
        raise ValueError(f"list shrank from {len(old)} to {len(new)} entries")
    return ([k for k in new if k not in old], [k for k in old if k not in new],
            [k for k in new if k in old and new[k] != old[k]])


def main(fetch=None):
    fetch = fetch or (lambda a: urllib.request.urlopen(URL.format(a), timeout=90).read().decode("utf-8-sig"))
    report, writes = [], []
    for annex in WIDTH:
        path = RAW / f"annex_{annex}.csv"
        try:
            text = fetch(annex)
            new, old = rows_of(text, annex), rows_of(path.read_text(encoding="utf-8-sig"), annex)
            added, removed, changed = compare(old, new)
        except Exception as e:
            print(f"Annex {annex} refused: {e}", file=sys.stderr)
            return 1
        for title, refs, src in (("Added", added, new), ("Removed", removed, old), ("Changed", changed, new)):
            report += [f"- {title} {annex}/{r}: {src[r][0][1][:120]}" for r in refs]
        if added or removed or changed:
            writes.append((path, text))
    state.mark_checked(ROOT, "EU")
    if not report:
        print("no change")
        return 0
    for path, text in writes:
        path.write_text(text, encoding="utf-8", newline="")
    (ROOT / "changes.md").write_text("Rule changes found. New entries without a stated start date are treated as "
                                     "already in force, so results err on the strict side until a date is added.\n\n"
                                     + "\n".join(report) + "\n", encoding="utf-8")
    state.log_change(ROOT, [r[2:] for r in report])
    print("\n".join(report))
    return 10


if __name__ == "__main__":
    sys.exit(main())
