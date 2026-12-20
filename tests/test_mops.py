"""Offline MOPS checks including the real parser process."""
import subprocess
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.datasources import mops


def page(stock):
    html = f"""<table><thead><tr><th>公司 代號</th><th>當月營收</th>
    <th>上月比較</th><th>去年同月比較</th><th>前期比較</th></tr></thead>
    <tbody><tr><td>{stock}</td><td>1,234</td><td>--</td><td>-2.5</td><td>3</td></tr>
    <tr><td>合計</td><td>1234</td><td></td><td></td><td></td></tr></tbody></table>"""
    return SimpleNamespace(content=html.encode("big5"))


class RevenueTests(unittest.TestCase):
    def test_startup_keeps_pandas_out_of_server(self):
        subprocess.run([sys.executable, "-c",
                        "import sys, app.main; assert 'pandas' not in sys.modules"], check=True)

    def test_both_markets_and_units(self):
        with patch.object(mops, "get", side_effect=[page("2330"), page("6488")]) as get:
            rows = mops.monthly_revenue_all(2026, 11)
        self.assertEqual([c.args[0] for c in get.call_args_list],
                         [mops.URL.format(market=m, y=115, m=11) for m in ("sii", "otc")])
        self.assertEqual(rows, [dict(stock_id=s, ym="2026-11", revenue=1234000.0,
                                     mom=None, yoy=-2.5, acc_yoy=3.0) for s in ("2330", "6488")])

    def test_bad_html_keeps_other_market(self):
        with patch.object(mops, "get", side_effect=[SimpleNamespace(content=b"bad"), page("6488")]):
            self.assertEqual([r["stock_id"] for r in mops.monthly_revenue_all(2026, 11)], ["6488"])
