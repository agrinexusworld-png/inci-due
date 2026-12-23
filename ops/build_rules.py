#!/usr/bin/env python3
"""Build dist/rules.json from the official annex exports and the US rule file.

Matching policy: a name the regulator itself ties to an entry is a direct hit
(conf 0). A hit found only through a shared CAS number is conf 1, and the engine
never turns a conf-1 hit into "banned" on its own.
"""
import csv, json, re, sys
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
CAS = re.compile(r"\b\d{2,7}-\d{2}-\d\b")
PCT = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")
BASIS = re.compile(r"\(\s*as\b|calculated as|expressed as|\(acid\)|\bas (?:Al|zinc|phenol|free base|acid|sulphate|hydrochloride)|\bRE\b|free base|Retinol Equivalent", re.I)
# Declared before Regulation (EU) 2023/1545, so already mandatory on every product.
OLD_ALLERGENS = {"45", "67", "69", "70", "71", "72", "73", "74", "75", "76", "77", "78", "80", "81",
                 "82", "84", "85", "86", "87", "88", "89", "90", "91", "92"}
# (regulation) -> (new products from, existing stock may be sold until)
DATES = {"2026/909": ("2027-01-01", "2028-07-01"), "2026/78": ("2026-05-01", "2026-05-01")}
# 2026/909 entries that carry no transition footnote: in force with the regulation itself.
NO_TRANSITION = {("III", r) for r in ("383", "384", "385", "386")} | {("V", "61"), ("II", "1597")}
PLANT = re.compile(r"\b(OIL|EXTRACT|LEAF|SEED|ROOT|FLOWER|FRUIT|WATER|RESIN|WAX|BARK|PEEL|HERB|STEM|JUICE|POWDER|GUM|BUTTER|WOOD|NEEDLE|BUD|CERA|TAR)\b")
# Preservative pairs: the entry is about the pair, not about the everyday half of it.
# INCI names the exports leave out. D4 is "Cyclotetrasiloxane" in the INCI dictionary.
EXTRA_NAMES = {("II", "1388"): {"CYCLOTETRASILOXANE"}}
ONLY_NAMES = {("V", "59"): {"SILVER CITRATE"}}
MONTHS = {m: i + 1 for i, m in enumerate("January February March April May June July August September October November December".split())}


def norm(s):
    s = s.replace("\u00ad", "").replace("\xa0", " ").upper().replace("ALUMINIUM", "ALUMINUM")
    return re.sub(r"\s+", " ", re.sub(r"[*®™†‡]", "", s)).strip(" .;,")


def clean(s):
    return re.sub(r"[ \t]+", " ", s.replace("\u00ad", "").replace("\xa0", " ")).strip()


def dates_in(text):
    return ["%s-%02d-%02d" % (y, MONTHS[m], int(d)) for d, m, y in
            re.findall(r"(\d{1,2}) (%s) (20\d\d)" % "|".join(MONTHS), text)]


def split_names(s):
    """Names are comma separated, but commas also occur inside names (1,3-DIOXANE)."""
    return [n for n in (norm(x) for x in re.split(r",(?!\d)|;", s)) if len(n) > 2]


def read_export(path, width):
    rows = list(csv.reader(open(path, encoding="utf-8-sig")))
    meta = " ".join(rows[0] + rows[1])
    start = next(i for i, r in enumerate(rows) if r and r[0] == "Reference Number")
    body = [r for r in rows[start + 1:] if len(r) == width]
    bad = [r for r in rows[start + 1:] if r and len(r) != width]
    if bad:
        raise SystemExit(f"{path.name}: {len(bad)} malformed rows, e.g. {bad[0][:3]}")
    stamp = re.search(r"Last update: (\d\d)/(\d\d)/(\d{4})", meta)
    return body, "-".join(reversed(stamp.groups()))


def limits(types, maxi, other):
    """Percent limits as [letter, product type, percent]; letters pair the two columns."""
    seg = lambda t: [(k, clean(v).replace("\n", " ")) for k, v in
                     re.findall(r"(?:^|\n)\s*\(?([a-z])\)\s*(.*?)(?=\n\s*\(?[a-z]\)\s|\Z)", t, re.S)]
    maxi = re.split(r"Footnote", maxi)[0]
    T, M = dict(seg(types)), seg(maxi)   # a letter can carry two limits, e.g. general and professional
    out = []
    if T and M and {k for k, _ in M} <= set(T):
        for k, v in M:
            out += [[k, T[k], float(p.replace(",", "."))] for p in PCT.findall(v)]
    else:
        out = [["", clean(types).replace("\n", " "), float(p.replace(",", "."))] for p in PCT.findall(maxi)]
    for p in re.findall(r"maximum concentration applied to[^.;%]*?exceed\s*(\d+(?:[.,]\d+)?)\s*%", other, re.S):
        out.append(["", "On-head / after mixing", float(p.replace(",", "."))])
    return out


def main():
    inv = list(csv.DictReader(open(RAW / "inventory_2019.csv", encoding="utf-8-sig")))
    by_cas, vocab = defaultdict(set), set()
    colour_code = defaultdict(set)
    for r in inv:
        n = norm(r["INCI name"])
        if not n:
            continue
        vocab.add(n)
        for c in CAS.findall(r["CAS No"]):
            by_cas[c].add(n)
        for ref in re.findall(r"IV[ /](\d+\w?)", r["Restriction"]):
            colour_code[ref].add(n)
    for r in csv.DictReader(open(RAW / "names_beautee.csv", encoding="utf-8-sig")):
        n = norm(r["name"])
        if n:
            vocab.add(n)
            for c in CAS.findall(r["casNo"]):
                by_cas[c].add(n)

    name_cas = defaultdict(set)
    for c, ns in by_cas.items():
        for n in ns:
            name_cas[n].add(c)

    entries, index, updated = [], defaultdict(dict), {}

    def add(e, names, cas):
        i = len(entries)
        entries.append(e)
        if (e["a"], e["r"]) in ONLY_NAMES:
            names, cas = ONLY_NAMES[e["a"], e["r"]], []
        for n in set(names) | EXTRA_NAMES.get((e["a"], e["r"]), set()):
            index[n][i] = 0
            vocab.add(n)
        for c in cas:
            for n in by_cas.get(c, ()):
                # Every CAS of the name sits in this entry and it is a defined chemical, not
                # a plant material (one CAS covers leaf, root and oil alike): same substance.
                same = name_cas[n] <= set(cas) and not PLANT.search(n)
                index[n][i] = min(index[n].get(i, 1), 0 if same else 1)

    def when(annex, ref, reg, text):
        for k, v in DATES.items():
            if k in reg:
                return ("2026-05-18",) * 2 if (annex, ref) in NO_TRANSITION else v
        d = dates_in(text) if re.search(r"\b[Ff]rom \d", text) else []
        if "placed on the Union market" in text and "made available" in text and len(d) >= 2:
            return d[0], d[1]
        return None, None

    # Annex II: prohibited
    rows, updated["II"] = read_export(RAW / "annex_II.csv", 11)
    for r in rows:
        ref, name, reg = r[0], clean(r[1]), r[4]
        if re.search(r"moved or deleted", name, re.I) or not name:
            continue
        cond = ("dye" if re.search(r"when used\s+as a substance in hair dye", name, re.I) or "in hair dye products" in name
                else "frag" if "used as a fragrance ingredient" in name
                else "nano" if "(nano)" in name.lower() and "massive" not in name.lower()
                else "exc" if re.search(r"particle diameter|except|unless|other than|\bif (?:it|they)\b", name, re.I) else "")
        new, old = when("II", ref, reg, "")
        e = dict(m="EU", a="II", r=ref, t=name[:400], u=reg, k="ban", c=cond, n=new, x=old)
        plain = norm(re.sub(r"\((?:INN|ISO)\)", "", name))
        add(e, set(split_names(r[8])) | ({plain} if len(plain) < 70 else set()), CAS.findall(r[2]))

    # Annex III: restricted. Allergen labelling and concentration limits run on different clocks.
    rows, updated["III"] = read_export(RAW / "annex_III.csv", 16)
    for r in rows:
        ref, reg = r[0], r[9]
        types, maxi, other, warn = (clean(r[i]) for i in (5, 6, 7, 8))
        if re.search(r"moved or deleted", r[1], re.I) or not (r[1] + r[2]).strip():
            continue
        gloss = [g for g in (clean(x) for x in re.split(r";|\n", r[2])) if len(g) > 2]
        names = set(split_names(r[13])) | {norm(g) for g in gloss}
        cas = CAS.findall(r[3])
        title = gloss[0] if gloss else clean(r[1])[:200]
        base = dict(m="EU", a="III", r=ref, t=title, u=reg)
        if re.search(r"0[.,]001\s*%", other):
            lab = re.search(r"indicated as\s*[‘'“](.+?)[’'”]", other.replace("\n", " "))
            old_one = ref in OLD_ALLERGENS
            e = dict(base, k="label", l=[clean(lab.group(1))] if lab else gloss or [title],
                     n=None if old_one else "2026-07-31", x=None if old_one else "2028-07-31",
                     u="(EU) 2023/1545" if not old_one else reg)
            if ref == "380":
                e.update(n="2026-05-01", x="2026-05-01", u=reg)
            add(e, names, cas)
        lim = limits(types, maxi, other)
        if not lim and not types and not warn and re.search(r"0[.,]001\s*%", other):
            continue
        new, old = when("III", ref, reg, other)
        e = dict(base, k="limit", lim=lim, b=bool(BASIS.search(maxi + " " + other)),
                 ty=types, mx=maxi, o=other, w=warn, n=new, x=old)
        if "(nano)" in title.lower():
            e["nano"] = True
        if ref == "381":
            e["t"] = "Aluminium-containing ingredients"
            e["grp"] = "al"
        add(e, names, cas)

    # Annexes IV-VI: positive lists. IV has an extra colour column.
    for annex, kind in (("IV", "colour"), ("V", "pres"), ("VI", "uv")):
        shift = 1 if annex == "IV" else 0
        rows, updated[annex] = read_export(RAW / f"annex_{annex}.csv", 16 + shift)
        seen = set()
        for r in rows:
            ref, title = r[0], clean(r[1])
            if re.search(r"moved or deleted", title, re.I) or not title or ref in seen:
                continue
            seen.add(ref)
            types, maxi, other, warn, reg = (clean(r[i + shift]) for i in (5, 6, 7, 8, 9))
            gloss = [norm(g) for g in re.split(r";|\n| / ", r[2])]
            names = set(split_names(r[13 + shift])) | {g for g in gloss if len(g) > 2}
            names |= {norm(p) for p in title.split(" / ") if len(p) < 60}
            if annex == "IV":
                names |= colour_code.get(ref, set())
            new, old = when(annex, ref, reg, other)
            add(dict(m="EU", a=annex, r=ref, t=title[:200], u=reg, k=kind,
                     lim=limits(types, maxi, ""), b=bool(BASIS.search(maxi)), ty=types, mx=maxi,
                     nano="nano" in (title + r[2]).lower() or ref in ("27a", "30a"),
                     o=other, w=warn, n=new, x=old), names, CAS.findall(r[3]))

    us = json.loads((ROOT / "data" / "us_rules.json").read_text(encoding="utf-8"))
    for zone in ("FED", "CA", "WA"):
        for r in us[zone]["rules"]:
            hits = {norm(n) for n in r["names"]}
            add(dict(m="US", a=zone, r=r["ref"], t=r["t"], u=us[zone]["title"], k="us", s=r["s"],
                     o=r.get("note", ""), n=r.get("from"), x=r.get("from"), sell=r.get("sell")), hits, r["cas"])

    vocab |= {"AQUA", "WATER", "PARFUM", "FRAGRANCE", "AROMA"}
    names = sorted(vocab)
    out = dict(built=datetime.now().strftime("%Y-%m-%d"), updated=updated,
               entries=[{k: v for k, v in e.items() if v not in (None, "", [], False)} for e in entries],
               names=names,
               index={n: [[i, c] for i, c in sorted(v.items())] for n, v in sorted(index.items())},
               uv=us["UV"]["allowed"],
               urls={z: us[z]["url"] for z in ("FED", "CA", "WA", "UV")})
    (ROOT / "dist").mkdir(exist_ok=True)
    (ROOT / "dist" / "rules.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(Counter((e["m"], e["a"], e["k"]) for e in entries))
    print("names", len(names), "indexed", len(index), "updated", updated)


if __name__ == "__main__":
    sys.exit(main())
