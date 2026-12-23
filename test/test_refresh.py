import importlib.util, shutil, tempfile, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("refresh", ROOT / "ops" / "refresh.py")
R = importlib.util.module_from_spec(spec); spec.loader.exec_module(R)


class Refresh(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp()); R.ROOT = self.tmp; R.RAW = self.tmp
        (self.tmp / "data").mkdir()
        for a in R.WIDTH:
            shutil.copy(ROOT / "data" / "raw" / f"annex_{a}.csv", self.tmp)
        self.txt = {a: (self.tmp / f"annex_{a}.csv").read_text(encoding="utf-8-sig") for a in R.WIDTH}

    def test_same(self):
        self.assertEqual(R.main(lambda a: self.txt[a]), 0)

    def test_line_breaks_are_not_a_change(self):
        noisy = {a: t.replace("\r\n", "\n").replace("\n", "\r\n") for a, t in self.txt.items()}
        self.assertEqual(R.main(lambda a: noisy[a]), 0)

    def test_added(self):
        new = dict(self.txt); new["II"] = new["II"].rstrip("\n") + '\n9999,"New thing",1-1-1,,x,,,,,,01/01/2027\n'
        self.assertEqual(R.main(lambda a: new[a]), 10)
        self.assertIn("Added II/9999", (self.tmp / "changes.md").read_text())

    def test_broken_download_keeps_old_file(self):
        before = (self.tmp / "annex_II.csv").read_bytes()
        for bad in ("<html>error</html>", "\n".join(self.txt["II"].split("\n")[:400])):
            self.assertEqual(R.main(lambda a: bad), 1)
        self.assertEqual((self.tmp / "annex_II.csv").read_bytes(), before)


unittest.main()
