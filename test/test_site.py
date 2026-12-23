import copy, importlib.util, json, re, unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import unquote
ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
spec = importlib.util.spec_from_file_location("build_site", ROOT / "ops" / "build_site.py")
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
CFG = json.loads((ROOT / "src" / "config.json").read_text(encoding="utf-8"))


class Site(unittest.TestCase):
    def test_selling_needs_seller_details(self):
        cfg = copy.deepcopy(CFG)
        cfg["checkoutUrl"] = ""
        B.check_selling(cfg)
        cfg["checkoutUrl"] = "https://buy.polar.sh/x"
        with self.assertRaises(SystemExit):
            B.check_selling(cfg)
        cfg.update(polarOrgId="o", priceText="p", seller=dict(name="n", email="e", address="a", registration=""))
        B.check_selling(cfg)

    def test_internal_links_exist(self):
        broken = set()
        for page in DIST.rglob("*.html"):
            for href in re.findall(r'(?:href|src)="([^"#:]+)(?:#[^"]*)?"', page.read_text(encoding="utf-8")):
                if not (page.parent / unquote(href)).exists():
                    broken.add((page.name, href))
        self.assertEqual(broken, set())

    def test_no_template_marks_left(self):
        for page in DIST.rglob("*.html"):
            self.assertNotRegex(page.read_text(encoding="utf-8"), r"\{\{|<!--(if|end)")

    def test_feed_sitemap_and_calendar(self):
        ET.parse(DIST / "feed.xml")
        self.assertGreater(len(ET.parse(DIST / "sitemap.xml").getroot()), 50)
        raw = (DIST / "deadlines.ics").read_bytes()
        self.assertTrue(all(len(x) <= 75 for x in raw.split(b"\r\n")))
        text = raw.decode().replace("\r\n ", "")
        self.assertEqual(text.count("BEGIN:VEVENT"), text.count("END:VEVENT"))
        ids = re.findall(r"UID:(.+)\r", text)
        self.assertEqual(len(ids), len(set(ids)))


unittest.main()
