#!/usr/bin/env python3
"""Compare the official Washington and federal texts with the copy the rules were written from.

A change never edits a rule by itself. It marks the zone as under review, which the site shows,
and is written to changes.md so that an issue is opened.
California's site refuses automated readers, so its date only moves after a manual review.

Exit codes: 0 no change, 10 changed, 1 a source could not be read for three weeks.
"""
import html, json, re, sys, urllib.request
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import state

ROOT = Path(__file__).resolve().parent.parent
STALE_DAYS = 21
UA = {"User-Agent": "Mozilla/5.0 (compatible; inci-due rule check)"}
LEG = "https://app.leg.wa.gov/{}/default.aspx?cite={}&full=true"
ECFR = "https://www.ecfr.gov/api/versioner/v1/versions/title-21.json?part={}"


def page_text(raw, start, end):
    """Readable text between two markers. Missing markers mean an error page or a new layout."""
    raw = re.sub(r"(?is)<(script|style|head).*?</\1>", "", raw)
    raw = re.sub(r"(?i)<(br|/p|/div|/tr|/td|/h\d|/li)[^>]*>", "\n", raw)
    text = html.unescape(re.sub(r"<[^>]+>", "", raw)).replace("\xa0", " ")
    lines = [" ".join(x.split()) for x in text.split("\n")]
    text = "\n".join(x for x in lines if x)
    a, b = text.find(start), text.rfind(end)
    if a < 0 or b <= a:
        raise ValueError("expected text not found")
    return text[a:b] + "\n"


def ecfr_text(raw):
    rows = {(v["identifier"], v["date"], v["name"], bool(v["removed"])) for v in json.loads(raw)["content_versions"]}
    if not rows:
        raise ValueError("no sections listed")
    return "\n".join(f"{d} {n}{' REMOVED' if gone else ''}" for i, d, n, gone in sorted(rows)) + "\n"


SOURCES = [
    ("WA", "wac_173-339", LEG.format("WAC", "173-339"), lambda r: page_text(r, "173-339-010", "Legislative questions or comments")),
    ("WA", "rcw_70A.560", LEG.format("RCW", "70A.560"), lambda r: page_text(r, "70A.560.005", "Legislative questions or comments")),
    ("FED", "cfr_21_700", ECFR.format(700), ecfr_text),
    ("FED", "cfr_21_250", ECFR.format(250), ecfr_text),
]


def main(fetch=None):
    fetch = fetch or (lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read().decode("utf-8", "replace"))
    failed, changed, report = set(), set(), []
    for zone, name, url, read in SOURCES:
        path = ROOT / "data" / "watch" / f"{name}.txt"
        try:
            new = read(fetch(url))
        except Exception as e:
            print(f"{name} not read: {e}", file=sys.stderr)
            failed.add(zone)
            continue
        old = path.read_text(encoding="utf-8") if path.exists() else None
        if new == old:
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(new, encoding="utf-8")
        if old is None:
            continue
        before, after = set(old.split("\n")), set(new.split("\n"))
        changed.add(zone)
        report.append(f"- {zone} text changed: {url}")
        report += [f"  - removed: {x[:300]}" for x in old.split("\n") if x not in after][:20]
        report += [f"  - added: {x[:300]}" for x in new.split("\n") if x not in before][:20]
    for zone in {s[0] for s in SOURCES} - failed:
        state.mark_checked(ROOT, zone, pending=zone in changed)
    if report:
        state.log_change(ROOT, [f"{z}: official text changed, under review" for z in sorted(changed)])
        with open(ROOT / "changes.md", "a", encoding="utf-8") as f:
            f.write("\nOfficial US text changed. `data/us_rules.json` needs a review.\n\n" + "\n".join(report) + "\n")
        print("\n".join(report))
        return 10
    seen = json.loads((ROOT / "data" / "checked.json").read_text(encoding="utf-8"))
    late = [z for z in failed if (date.today() - date.fromisoformat(seen[z])).days > STALE_DAYS]
    print(f"stale: {late}" if late else "no change")
    return 1 if late else 0


if __name__ == "__main__":
    sys.exit(main())
