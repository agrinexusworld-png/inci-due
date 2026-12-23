import importlib.util, json, tempfile, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("watch_us", ROOT / "ops" / "watch_us.py")
W = importlib.util.module_from_spec(spec); spec.loader.exec_module(W)

WAC = "<p>menu</p><div>173-339-010</div><td>DMDM&nbsp;Hydantoin</td><p>6440-58-0</p><p>Legislative questions or comments</p>"
RCW = "<div>70A.560.005</div><p>Finding</p><p>Legislative questions or comments</p>"
CFR = json.dumps({"content_versions": [{"identifier": "700.11", "date": "2016-11-29", "name": "Bithionol", "removed": False}]})


class Watch(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp()); W.ROOT = self.tmp
        (self.tmp / "data").mkdir()
        (self.tmp / "data" / "checked.json").write_text('{"WA":"2020-01-01","FED":"2020-01-01","pending":[]}')
        self.assertEqual(W.main(self.fetch()), 0)   # first run stores the baseline

    def fetch(self, wac=WAC):
        return lambda u: wac if "173-339" in u else RCW if "70A" in u else CFR

    def state(self):
        return json.loads((self.tmp / "data" / "checked.json").read_text())

    def test_same_text(self):
        self.assertEqual(W.main(self.fetch()), 0)
        self.assertEqual(self.state()["pending"], [])

    def test_change_puts_the_zone_under_review(self):
        self.assertEqual(W.main(self.fetch(WAC.replace("6440-58-0", "6440-58-0; 1-2-3"))), 10)
        self.assertEqual(self.state()["pending"], ["WA"])
        self.assertIn("1-2-3", (self.tmp / "changes.md").read_text())

    def test_error_page_is_not_a_change(self):
        before = (self.tmp / "data" / "watch" / "wac_173-339.txt").read_text()
        self.assertEqual(W.main(self.fetch("<html>Enable JavaScript</html>")), 0)
        self.assertEqual((self.tmp / "data" / "watch" / "wac_173-339.txt").read_text(), before)
        self.assertEqual(self.state()["pending"], [])

    def test_long_outage_fails(self):
        (self.tmp / "data" / "checked.json").write_text('{"WA":"2020-01-01","FED":"2020-01-01","pending":[]}')
        self.assertEqual(W.main(self.fetch("<html></html>")), 1)


unittest.main()
