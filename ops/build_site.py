#!/usr/bin/env python3
"""Build everything around the checker: config.js, deadline and ingredient pages, calendar, feed, sitemap, legal pages.

Selling cannot start by accident: with a checkout link set, the build fails until the seller details that the
terms page must show are filled in.
"""
import json, re, shutil
from collections import defaultdict
from datetime import date, datetime, timezone
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC, DIST, DATA = ROOT / "src", ROOT / "dist", ROOT / "data"
ZONE = {"EU": ("EU", "유럽"), "FED": ("US federal", "미국 연방"), "CA": ("California", "캘리포니아"), "WA": ("Washington State", "워싱턴주")}

T = {
    "en": dict(brand="INCI Due", check="Checker", dl="Deadlines", ai="For AI tools", terms="Terms", privacy="Privacy", other="한국어",
               dlh="Cosmetic ingredient deadlines, EU and US",
               dlp="Every upcoming start date and last sale date in our rule set, rebuilt each week from official sources.",
               cal="Add to calendar (.ics)", feed="Follow rule changes (feed)", log="Recent rule changes",
               start="Applies to new products", ban="Ban or limit starts", sell="Last day to sell existing stock",
               sellwa="Last day for in-state retailers to sell existing stock",
               h="{} in cosmetics: EU and US rules", desc="Is {} allowed in cosmetics? EU and US status, limits and dates, with links to the rules.",
               zone="Where", status="Status", detail="Limits and conditions", when="Dates", src="Source",
               s=dict(ban="Prohibited", limit="Restricted", label="Must be named on the label", pres="Allowed preservative, with limits", uv="Allowed UV filter, with limits", colour="Allowed colorant, with conditions", check="Restricted under conditions"),
               cond=dict(dye="as a hair dye substance", frag="when used as a fragrance ingredient", nano="in nano form", exc="unless an exception is met"),
               inforce="In force", frm="From {}", stock="Existing stock until {}", also="Also listed as", cta="Check a full ingredient list",
               note="First screening only, not legal advice. Read the linked rule and have a regulatory expert confirm before launch.",
               built="Built {}", checked="Checked against official sources", pend="The official text for {} changed and is being reviewed. Results for it may be out of date."),
    "ko": dict(brand="INCI 마감", check="검사기", dl="마감 일정", ai="AI 도구 연결", terms="이용약관", privacy="개인정보 안내", other="English",
               dlh="화장품 성분 규제 마감 일정, 유럽과 미국",
               dlp="규정 자료에 있는 모든 적용 시작일과 재고 판매 종료일입니다. 공식 자료로 매주 다시 만듭니다.",
               cal="달력에 추가 (.ics)", feed="규정 변경 소식 받기 (피드)", log="최근 규정 변경",
               start="신규 제품에 적용 시작", ban="판매 금지·제한 시작", sell="기존 재고 판매 종료",
               sellwa="주내 소매점의 기존 재고 판매 종료",
               h="{} 화장품 규제: 유럽과 미국", desc="{} 성분을 화장품에 쓸 수 있는지, 유럽과 미국의 한도와 시행일을 규정 링크와 함께 확인하세요.",
               zone="지역", status="판정", detail="한도와 조건", when="시점", src="근거",
               s=dict(ban="금지", limit="제한", label="라벨에 개별 표시", pres="한도 내 허용 보존제", uv="한도 내 허용 자외선차단 성분", colour="조건부 허용 색소", check="조건부 제한"),
               cond=dict(dye="염모제 성분으로 쓸 때", frag="향료로 쓸 때", nano="나노 형태일 때", exc="예외 조건을 충족하지 않으면"),
               inforce="시행 중", frm="{}부터", stock="기존 재고는 {}까지", also="같은 규정이 적용되는 이름", cta="전성분 전체 검사하기",
               note="1차 선별용 참고 자료이며 법률 자문이 아닙니다. 출시 전에 규정 원문과 규제 전문가의 확인을 받으세요.",
               built="{} 생성", checked="공식 자료와 마지막으로 대조한 날", pend="{} 공식 원문이 바뀌어 검토하고 있습니다. 해당 지역의 결과가 최신이 아닐 수 있습니다."),
}


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:80]


def nice(name):
    """INCI names are stored in capitals. Codes and short all-letter abbreviations stay as they are."""
    return " ".join(w if re.search(r"\d", w) or w in {"CI", "PEG", "PPG", "MEA", "MIPA", "TEA", "DEA", "DMDM", "MDM", "DMHF", "PCA", "EDTA", "HC", "PFOA", "PFOS"}
                    else re.sub(r"[A-Z]+", lambda m: m.group(0).capitalize(), w) for w in name.split(" "))


def source(e, rules):
    if e["m"] == "US":
        zone = rules["urls"].get(e["a"], "")
        return zone, f'{e["u"]}, {e["r"]}'
    m = re.search(r"\((?:EU|EC)\)\s*(\d{4})/(\d+)", e.get("u", ""))
    url = f"https://eur-lex.europa.eu/eli/reg/{m.group(1)}/{int(m.group(2))}/oj" if m else rules["urls"].get("EU", "")
    return url, f'Annex {e["a"]}/{e["r"]}, {e.get("u", "")}'


def kind(e):
    return e["s"] if e["k"] == "us" else e["k"]


def dates(e):
    """(start, last sale day). Rules without a future date return None."""
    return e.get("n"), e.get("sell") or e.get("x")


class Site:
    def __init__(self, cfg, rules, checked, log, today):
        self.cfg, self.rules, self.checked, self.log, self.today = cfg, rules, checked, log, today
        self.base, self.urls = cfg["siteUrl"], []

    def page(self, path, lang, title, desc, body, alt=None, depth=0):
        """alt: path of the same page in the other language."""
        t, up, o = T[lang], "../" * path.count("/"), "ko" if lang == "en" else "en"
        pre = up + ("ko/" if lang == "ko" else "")
        links = f'<link rel="canonical" href="{self.base}{path}">'
        if alt:
            links += "".join(f'<link rel="alternate" hreflang="{l}" href="{self.base}{p}">' for l, p in ((lang, path), (o, alt)))
        counter = f'<script data-goatcounter="https://{escape(self.cfg["counter"])}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>' if self.cfg["counter"] else ""
        switch = f'<a href="{up}{alt}" lang="{o}">{t["other"]}</a>' if alt else ""
        html = f'''<!DOCTYPE html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title><meta name="description" content="{escape(desc)}">{links}
<link rel="alternate" type="application/atom+xml" href="{self.base}feed.xml"><link rel="icon" href="{up}favicon.svg"><link rel="stylesheet" href="{up}page.css"></head>
<body><header><a class="brand" href="{up}index.html">{t["brand"]}</a><nav><a href="{up}index.html">{t["check"]}</a><a href="{pre}deadlines.html">{t["dl"]}</a><a href="{pre}ai.html">{t["ai"]}</a>{switch}</nav></header>
<main>{body}</main>
<footer><p>{t["note"]}</p><p>{self.checked_line(lang)}</p><p><a href="{pre}terms.html">{t["terms"]}</a><a href="{pre}privacy.html">{t["privacy"]}</a><a href="https://github.com/{self.cfg["repo"]}/issues">GitHub</a></p></footer>{counter}</body></html>
'''
        out = DIST / path
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(html, encoding="utf-8")
        self.urls.append(path)

    def checked_line(self, lang):
        i = 1 if lang == "ko" else 0
        line = T[lang]["checked"] + ": " + ", ".join(f"{ZONE[z][i]} {self.checked[z]}" for z in ZONE)
        if self.checked["pending"]:
            line += "<br><strong>" + T[lang]["pend"].format(", ".join(ZONE[z][i] for z in self.checked["pending"])) + "</strong>"
        return line

    def groups(self):
        """Ingredients that share exactly the same rules become one page."""
        by = defaultdict(list)
        for name, hits in self.rules["index"].items():
            ids = tuple(i for i, c in hits if c == 0)
            es = [self.rules["entries"][i] for i in ids]
            dated = any((d or "") > self.today for e in es for d in dates(e))
            if ids and (dated or any(e["m"] == "US" for e in es)):
                by[ids].append(name)
        used, out = set(), []
        for ids, names in sorted(by.items(), key=lambda kv: kv[1][0]):
            titles = {self.rules["entries"][i]["t"].upper() for i in ids}
            names.sort(key=lambda n: (n not in titles, len(n), n))
            s = slug(names[0]) or "entry"
            while s in used:
                s += "-2"
            used.add(s)
            out.append((s, names, ids))
        return out

    def ingredient(self, s, names, ids):
        for lang in ("en", "ko"):
            t, i = T[lang], 1 if lang == "ko" else 0
            rows = ""
            for e in sorted((self.rules["entries"][x] for x in ids), key=lambda e: (e["m"], e["a"])):
                zone = ZONE["EU" if e["m"] == "EU" else e["a"]][i]
                st = t["s"][kind(e)]
                if e.get("c") in t["cond"]:
                    st += f' ({t["cond"][e["c"]]})'
                lim = "<br>".join(escape(f'{x[1] + ": " if x[1] else ""}{x[2]:g}%') for x in e.get("lim", []))
                if not lim and e["k"] != "label":
                    lim = escape(e.get("mx", "") or e.get("ty", ""))
                more = escape(e.get("o", ""))[:700]
                n, x = dates(e)
                when = t["frm"].format(n) if n and n > self.today else t["inforce"]
                if x and x != n and x >= self.today:
                    when += "<br>" + t["stock"].format(x)
                url, cite = source(e, self.rules)
                rows += (f'<tr><td>{zone}</td><td><strong class="{kind(e)}">{st}</strong></td><td>{lim}{"<br>" if lim and more else ""}<span class="small">{more}</span></td>'
                         f'<td>{when}</td><td><a href="{escape(url)}">{escape(cite)}</a></td></tr>')
            name = nice(names[0])
            others = ", ".join(escape(nice(n)) for n in names[1:40])
            head = "".join(f"<th>{t[k]}</th>" for k in ("zone", "status", "detail", "when", "src"))
            body = (f'<h1>{escape(t["h"].format(name))}</h1><div class="scroll"><table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table></div>'
                    + (f'<h2>{t["also"]}</h2><p>{others}</p>' if others else "")
                    + f'<p><a class="btn" href="{"../" if lang == "en" else "../../"}index.html#i={escape(names[0], quote=True).replace(" ", "%20")}">{t["cta"]}</a></p>')
            path = f"i/{s}.html"
            self.page(path if lang == "en" else "ko/" + path, lang, t["h"].format(name), t["desc"].format(name), body, "ko/" + path if lang == "en" else path)

    def events(self, groups):
        page_of, ev, us_names = {}, defaultdict(dict), defaultdict(dict)
        for s, names, ids in groups:
            for i in ids:
                page_of.setdefault(i, s)
                us_names[i][nice(names[0])] = s
        for i, e in enumerate(self.rules["entries"]):
            zone = "EU" if e["m"] == "EU" else e["a"]
            n, x = dates(e)
            for d, what in ((n, "start" if zone == "EU" else "ban"), (x, "sellwa" if zone == "WA" else "sell")):
                if d and d >= self.today and not (what.startswith("sell") and d == n):
                    if e["m"] == "US" and i in us_names:   # one US entry covers a whole list of substances
                        ev[d, zone, what].update(us_names[i])
                        continue
                    ev[d, zone, what].setdefault(re.sub(r"\s+", " ", e["t"])[:110], page_of.get(i))
        return sorted(ev.items())

    def deadlines(self, events):
        for lang in ("en", "ko"):
            t, i = T[lang], 1 if lang == "ko" else 0
            up = "" if lang == "en" else "../"
            body = f'<h1>{t["dlh"]}</h1><p>{t["dlp"]}</p><p><a class="btn" href="{up}deadlines.ics">{t["cal"]}</a> <a class="btn" href="{up}feed.xml">{t["feed"]}</a></p>'
            for (d, zone, what), items in events:
                li = "".join(f'<li><a href="i/{s}.html">{escape(n)}</a></li>' if s else f"<li>{escape(n)}</li>" for n, s in sorted(items.items()))
                body += f'<section><h2><time datetime="{d}">{d}</time> {ZONE[zone][i]}</h2><p>{t[what]}</p><ul class="cols">{li}</ul></section>'
            body += f'<h2>{t["log"]}</h2>' + "".join(
                f'<h3>{c["date"]}</h3><ul>' + "".join(f"<li>{escape(x)}</li>" for x in c["items"][:60]) + "</ul>" for c in self.log[:12])
            p = "deadlines.html"
            self.page(p if lang == "en" else "ko/" + p, lang, t["dlh"], t["dlp"], body, "ko/" + p if lang == "en" else p)

    def calendar(self, events):
        def esc(s):
            return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")

        def fold(line):
            out, cur = [], b""
            for ch in line:
                b = ch.encode()
                if len(cur) + len(b) > 73:
                    out.append(cur.decode()); cur = b" "
                cur += b
            return "\r\n".join(out + [cur.decode()])
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//INCI Due//Deadlines//EN", "X-WR-CALNAME:Cosmetic ingredient deadlines", "X-PUBLISHED-TTL:P1D"]
        for (d, zone, what), items in events:
            lines += ["BEGIN:VEVENT", "UID:" + f"{d}-{zone}-{what}@inci-due".lower(), f"DTSTAMP:{stamp}", f"DTSTART;VALUE=DATE:{d.replace('-', '')}",
                      f"SUMMARY:{esc(ZONE[zone][0] + ': ' + T['en'][what] + f' ({len(items)})')}",
                      f"DESCRIPTION:{esc(chr(10).join(sorted(items))[:3000])}", f"URL:{self.base}deadlines.html", "END:VEVENT"]
        (DIST / "deadlines.ics").write_text("\r\n".join(map(fold, lines + ["END:VCALENDAR"])) + "\r\n", encoding="utf-8", newline="")

    def feed(self):
        when = lambda d: d + "T00:00:00Z"
        items = "".join(
            f'<entry><id>{self.base}deadlines.html#{c["date"]}</id><title>Rule changes {c["date"]} ({len(c["items"])})</title><updated>{when(c["date"])}</updated>'
            f'<link href="{self.base}deadlines.html"/><content type="text">{escape(chr(10).join(c["items"][:200]))}</content></entry>' for c in self.log[:50])
        (DIST / "feed.xml").write_text(f'<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><id>{self.base}feed.xml</id><title>INCI Due: cosmetic rule changes</title>'
                                       f'<updated>{when(self.log[0]["date"])}</updated><author><name>INCI Due</name></author><link rel="self" href="{self.base}feed.xml"/>{items}</feed>\n', encoding="utf-8")

    def texts(self):
        """Pages written by hand in src/pages/<lang>/<name>.html. First line: title."""
        c, sel = self.cfg, self.cfg["seller"]
        for f in sorted((SRC / "pages" / "en").glob("*.html")):
            for lang in ("en", "ko"):
                raw = (SRC / "pages" / lang / f.name).read_text(encoding="utf-8")
                raw = re.sub(r"<!--if (!?)(\w+)-->(.*?)<!--end-->",
                             lambda m: m.group(3) if bool(c["checkoutUrl"] if m.group(2) == "selling" else c.get(m.group(2))) != bool(m.group(1)) else "", raw, flags=re.S)
                for k, v in {"repo": c["repo"], "site": self.base, "price": c["priceText"], "freeBatch": c["freeBatch"], "checkout": c["checkoutUrl"],
                             **{f"seller_{k}": v for k, v in sel.items()}}.items():
                    raw = raw.replace("{{" + k + "}}", escape(str(v)))
                title, body = raw.split("\n", 1)
                self.page(f.name if lang == "en" else "ko/" + f.name, lang, f'{title} | {T[lang]["brand"]}', title, f"<h1>{title}</h1>{body}", "ko/" + f.name if lang == "en" else f.name)

    def finish(self):
        locs = "".join(f"<url><loc>{self.base}{u}</loc></url>" for u in [""] + self.urls)
        (DIST / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{locs}</urlset>\n', encoding="utf-8")
        (DIST / "llms.txt").write_text(f"""# INCI Due

> Free screening of cosmetic ingredient lists (INCI) against EU Annexes II to VI, FDA, California and Washington rules, with start dates and last sale dates. Not legal advice.

- [Upcoming deadlines]({self.base}deadlines.html)
- [Calendar file]({self.base}deadlines.ics)
- [Rule change feed]({self.base}feed.xml)
- [Rule data, JSON]({self.base}rules.json)
- [MCP server for AI assistants]({self.base}ai.html)
""", encoding="utf-8")


def check_selling(cfg):
    if not cfg["checkoutUrl"]:
        return
    need = {"polarOrgId": cfg["polarOrgId"], "priceText": cfg["priceText"], **{"seller." + k: cfg["seller"][k] for k in ("name", "email", "address")}}
    missing = [k for k, v in need.items() if not v]
    if missing or not cfg["checkoutUrl"].startswith("https://"):
        raise SystemExit("Selling is on but these are missing in src/config.json: " + ", ".join(missing or ["an https checkoutUrl"]))


def main():
    cfg = json.loads((SRC / "config.json").read_text(encoding="utf-8"))
    check_selling(cfg)
    for d in ("i", "ko"):
        shutil.rmtree(DIST / d, ignore_errors=True)
    for f in ("index.html", "app.js", "engine.js", "page.css", "favicon.svg"):
        shutil.copy(SRC / f, DIST / f)
    checked = json.loads((DATA / "checked.json").read_text(encoding="utf-8"))
    public = {k: cfg[k] for k in ("checkoutUrl", "polarOrgId", "priceText", "counter", "freeBatch", "allowDownload")}
    public.update(feedbackUrl=f'https://github.com/{cfg["repo"]}/issues/new', checked=checked)
    (DIST / "config.js").write_text("window.APP_CONFIG = " + json.dumps(public, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
    site = Site(cfg, json.loads((DIST / "rules.json").read_text(encoding="utf-8")), checked,
                json.loads((DATA / "changelog.json").read_text(encoding="utf-8")), date.today().isoformat())
    groups = site.groups()
    for g in groups:
        site.ingredient(*g)
    events = site.events(groups)
    site.deadlines(events)
    site.calendar(events)
    site.feed()
    site.texts()
    site.finish()
    print(f"{len(site.urls)} pages, {len(events)} deadlines")


if __name__ == "__main__":
    main()
