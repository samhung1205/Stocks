"""Short-lived pandas parser. Only public MOPS HTML and rows cross the pipes."""
import io
import json
import sys

import pandas as pd


def parse(ym: str, pages: list[str]) -> list[dict]:
    out = []
    for html in pages:
        try:
            tables = pd.read_html(io.StringIO(html))
        except Exception:
            continue
        for df in tables:
            # 目標表：多層欄位含「公司代號」「營業收入-當月營收」等
            cols = ["".join(map(str, c)) if isinstance(c, tuple) else str(c)
                    for c in df.columns]
            cols = [c.replace(" ", "").replace("　", "") for c in cols]
            df.columns = cols
            id_col = next((c for c in cols if "公司代號" in c), None)
            rev_col = next((c for c in cols if "當月營收" in c and "去年" not in c), None)
            if not id_col or not rev_col:
                continue
            mom_col = next((c for c in cols if "上月比較" in c), None)
            yoy_col = next((c for c in cols if "去年同月" in c), None)
            acc_col = next((c for c in cols if "前期比較" in c), None)
            for _, row in df.iterrows():
                sid = str(row[id_col]).strip()
                if not sid.isdigit() or len(sid) < 4:
                    continue
                rev = pd.to_numeric(row[rev_col], errors="coerce")
                if pd.isna(rev):
                    continue
                def f(col):
                    if not col:
                        return None
                    v = pd.to_numeric(row[col], errors="coerce")
                    return None if pd.isna(v) else float(v)
                out.append({
                    "stock_id": sid, "ym": ym,
                    "revenue": float(rev) * 1000,  # 千元 → 元
                    "mom": f(mom_col), "yoy": f(yoy_col), "acc_yoy": f(acc_col),
                })
    return out


if __name__ == "__main__":
    json.dump(parse(**json.load(sys.stdin.buffer)), sys.stdout)
