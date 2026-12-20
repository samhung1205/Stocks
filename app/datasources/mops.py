"""公開資訊觀測站（MOPS）：全市場月營收彙總（一次請求拿整月全部公司）。

端點：https://mops.twse.com.tw/nas/t21/{sii|otc}/t21sc03_{民國年}_{月}_0.html
Big5 編碼 HTML 表格。這是免費來源中唯一能「一次拿全市場月營收」的管道，
供篩選器用；個股歷史月營收走 FinMind。
"""
import json
from pathlib import Path
import subprocess
import sys
import threading

from app.datasources.base import get

# MOPS 2024 改版後，彙總表留在舊版網域 mopsov
URL = "https://mopsov.twse.com.tw/nas/t21/{market}/t21sc03_{y}_{m}_0.html"


_parser_lock = threading.Lock()


def monthly_revenue_all(year: int, month: int) -> list[dict]:
    """抓取 year-month（西元）上市＋上櫃全部公司月營收。回傳 month_revenue 列。"""
    pages: list[str] = []
    ym = f"{year}-{month:02d}"
    for market in ("sii", "otc"):
        url = URL.format(market=market, y=year - 1911, m=month)
        try:
            resp = get(url)
            html = resp.content.decode("big5", errors="ignore")
        except Exception:
            continue
        pages.append(html)
    if not pages:
        return []

    # Keep HTTP throttling and retries here. Release pandas and its native
    # allocations after each month, even when the server stays up for weeks.
    with _parser_lock:
        result = subprocess.run(
            [sys.executable, "-I", str(Path(__file__).with_name("_mops_parser.py"))],
            input=json.dumps({"ym": ym, "pages": pages}, ensure_ascii=False).encode(),
            stdout=subprocess.PIPE, check=True,
        )
    return json.loads(result.stdout)
