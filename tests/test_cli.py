import importlib.util
import pathlib
import unittest

PATH = pathlib.Path(__file__).resolve().parents[1] / "cli" / "yanzhen.py"
SPEC = importlib.util.spec_from_file_location("yanzhen_cli", PATH)
MOD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MOD)


class CliTests(unittest.TestCase):
    def test_detect_os_returns_known(self):
        self.assertIn(MOD.detect_os(), {"linux", "windows", "termux", "darwin"})

    def test_render_display_escapes(self):
        html = MOD.render_display({"title": "<T>", "body": "B", "links": [{"label": "L", "href": "https://x"} ]})
        self.assertIn("&lt;T&gt;", html)
        self.assertIn('href="https://x"', html)
        self.assertIn("B", html)

    def test_render_display_uses_custom_html(self):
        html = MOD.render_display({"html": "<h1>custom</h1>"})
        self.assertEqual(html, "<h1>custom</h1>")

    def test_stats_snapshot(self):
        s = MOD.Stats()
        s.hit()
        s.hit(error=True)
        snap = s.snapshot()
        self.assertEqual(snap["requests_total"], 2)
        self.assertEqual(snap["errors"], 1)

    def test_consent_hash_stable(self):
        self.assertEqual(len(MOD.sha256_text(MOD.LEGAL_SUMMARY)), 64)


if __name__ == "__main__":
    unittest.main()
