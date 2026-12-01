"""交易日誌：買進前八句話計畫、交易紀錄、持倉與績效統計。

核心紀律（框架第六章）：先決定最多能虧多少，再反推部位大小。
本機研究助手只整理現有資料與待確認假說；不呼叫外部模型、不替使用者
宣稱市場共識或個人資訊優勢，也不自動建立計畫或記錄成交。

帳戶風險（risk_overview）與紀律檢查（discipline）都是唯讀計算：交易本金與
單筆風險比例由使用者輸入、隨計畫保存為快照；無停損或無報價的持倉列為
「風險未知」，不當成 0。紀律檢查以每日收盤判斷，不含盤中價格。
"""
import datetime as dt
from collections import defaultdict

from sqlalchemy import insert

from app.config import FEE_RATE, FEE_DISCOUNT, TAX_RATE
from app.db import engine, query_all, query_one
from app.db.tables import trade_plans, trades


PLAN_QUESTIONS = {
    "q1_reason": "研究這家公司的理由",
    "q2_growth_from": "成長來源與後續驗證",
    "q3_market_view": "市場目前的預期",
    "q4_my_edge": "我的看法或研究優勢",
    "q5_priced_in": "價格反映了多少成長",
    "q6_catalyst": "下一個追蹤事件",
    "q7_wrong_signal": "判斷失效的訊號",
}
RESEARCH_FOCUS = {
    "growth": "營收與獲利成長", "quality": "獲利與現金流品質",
    "trend": "價格趨勢與籌碼", "valuation": "估值與安全邊際",
    "observe": "先建立觀察，再決定是否進場",
}


def draft_plan(stock_id: str, focus: str = "observe") -> dict:
    """Read-only evidence draft; all seven answers require human review.

    Retains the original q5/q6/q7/price response keys. New fields contain an
    observed-data snapshot and explicit unknowns, never invented consensus,
    catalysts, risk budgets or personal advantages. No external service call.
    """
    from app.services import stock_view, alerts as alerts_svc

    if focus not in RESEARCH_FOCUS:
        raise ValueError("未知的研究方向")
    overview = stock_view.overview(stock_id)
    if not overview:
        raise LookupError("找不到這檔股票，請先確認代號")
    info, quote = overview["info"], overview.get("quote") or {}
    val = stock_view.valuation_band(stock_id)
    tech = stock_view.technical_summary(stock_id)
    alist = alerts_svc.scan(stock_id)
    revenue = stock_view.revenue_series(stock_id, 3)
    financials = stock_view.financial_series(stock_id)
    cur = val.get("current") or {}
    facts = []

    def fact(label, value, as_of, source):
        facts.append({"label": label, "value": value, "as_of": as_of, "source": source})

    if quote.get("close") is not None:
        fact("最近收盤", f"{quote['close']:,.2f} 元", quote.get("date"), "每日行情")
    growth_parts = []
    if revenue and revenue[-1].get("yoy") is not None:
        r = revenue[-1]
        text = f"{r['ym']} 月營收年增率 {r['yoy']:+.1f}%"
        growth_parts.append(text)
        fact("月營收", text, r["ym"], "月營收資料")
    if financials:
        f = financials[-1]
        if f.get("eps") is not None:
            text = f"{f['quarter']} 每股盈餘 {f['eps']:.2f} 元"
            growth_parts.append(text)
            fact("獲利", text, f["quarter"], "季財報")
        if f.get("op_cashflow") is not None:
            fact("營業現金流", f"{f['op_cashflow']/1e8:,.2f} 億元", f["quarter"], "季財報")
    q5_parts = []
    if cur.get("pe") is not None and val.get("pe_percentile") is not None:
        q5_parts.append(f"本益比 {cur['pe']:.1f} 倍，位於現有歷史樣本第 {val['pe_percentile']:.0f} 百分位")
    if val.get("eps_ttm") is not None:
        q5_parts.append(f"近四季EPS合計 {val['eps_ttm']:.2f} 元")
    if cur.get("dividend_yield") is not None:
        q5_parts.append(f"殖利率 {cur['dividend_yield']:.1f}%")
    if q5_parts:
        fact("估值", "；".join(q5_parts), cur.get("date"), "估值紀錄及財報")
    wrong = [a["message"] for a in alist]
    if tech.get("ma60"):
        wrong.append(f"追蹤股價是否跌破60日線（本次參考值 {tech['ma60']} 元）")
    if tech.get("ma240"):
        wrong.append(f"追蹤股價是否跌破年線（本次參考值 {tech['ma240']} 元）")
    company = f"{stock_id} {info['name']}"
    answers = {
        "q1_reason": f"研究假說：以「{RESEARCH_FOCUS[focus]}」為方向追蹤 {company}；先確認下列證據與風險，再決定是否進場。行情資料日期：{quote.get('date') or '尚無資料'}。",
        "q2_growth_from": ("已知資料：" + "；".join(growth_parts) + "。後續需確認產品、訂單或價格能否延續；歷史數字不代表未來成長。"
                           if growth_parts else "待查證：目前缺少足以整理成長來源的營收或獲利資料，需先補充公司營運證據。"),
        "q3_market_view": "待查證：目前沒有經查核的市場共識資料；不能把股價走勢或我的研究假說當成市場預期。",
        "q4_my_edge": "待查證：尚未記錄可驗證的個人研究優勢；先以公開資料持續追蹤，不假設自己擁有資訊優勢。",
        "q5_priced_in": ("已知資料：" + "；".join(q5_parts) + f"。估值資料日期：{cur.get('date') or '未提供'}。是否反映未來成長仍需結合獲利假設判斷。"
                         if q5_parts else "待查證：估值資料不足，尚無法判斷價格反映程度。"),
        "q6_catalyst": "待查證：下一次月營收、季報或法說會是追蹤節點；實際日期與事件內容需查核公司公告，尚不視為已確認的催化劑。",
        "q7_wrong_signal": ("追蹤條件：" + "；".join(wrong) + "。均線會變動，應搭配營運證據重新檢視。"
                            if wrong else "待查證：目前沒有足夠資料產生具體失效條件；進場前需補上可觀察的條件。"),
    }
    entry, stop = quote.get("close"), tech.get("ma60")
    if entry is None or stop is None or not 0 < stop < entry:
        stop = None
    return {
        **answers, "stock_id": stock_id, "name": info["name"], "focus": focus,
        "assistant_mode": "local_evidence", "generated_at": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "quote_date": quote.get("date"), "evidence": facts,
        "questions": [{"key": key, "label": label, "text": answers[key],
                       "pending": answers[key].startswith("待查證：")} for key, label in PLAN_QUESTIONS.items()],
        "warnings": [a["message"] for a in alist],
        "entry_price": entry, "stop_price": stop,
        "price_note": "收盤與60日線只是本次資料參考，請確認實際計畫價格；最大虧損及目標價由你設定。",
    }


def suggest_position(entry: float, stop: float, max_loss: float) -> dict:
    """由最大虧損金額與停損價反推部位（股）。"""
    risk_per_share = entry - stop
    if risk_per_share <= 0:
        return {"error": "停損價必須低於進場價"}
    shares = int(max_loss / risk_per_share)
    lots = shares // 1000
    return {
        "risk_per_share": round(risk_per_share, 2),
        "max_shares": shares,
        "suggest_lots": lots,
        "suggest_shares": lots * 1000 if lots else shares,
        "capital_needed": round(shares * entry),
    }


def _optional_positive(value, label: str, upper: float | None = None) -> float | None:
    if value in (None, ""):
        return None
    try:
        value = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{label}必須是數字")
    if not value > 0 or (upper is not None and value > upper):
        raise ValueError(f"{label}必須大於 0" + (f" 且不超過 {upper:g}" if upper else ""))
    return value


def create_plan(payload: dict) -> int:
    row = {k: payload.get(k) for k in (
        "stock_id", "horizon", "q1_reason", "q2_growth_from", "q3_market_view",
        "q4_my_edge", "q5_priced_in", "q6_catalyst", "q7_wrong_signal",
        "q8_max_loss", "entry_price", "stop_price", "target_price",
        "position_shares")}
    row["account_capital"] = _optional_positive(payload.get("account_capital"), "交易本金")
    row["risk_pct"] = _optional_positive(payload.get("risk_pct"), "單筆風險比例", 100)
    row["created_at"] = dt.datetime.now().isoformat(timespec="seconds")
    row["status"] = "open"
    with engine.begin() as conn:
        result = conn.execute(insert(trade_plans).values(**row))
        return result.inserted_primary_key[0]


def plan_completeness(plan: dict) -> list[str]:
    """八句話未填清單（提示，不強制擋單）。"""
    labels = {
        "q1_reason": "1. 我買這家公司是因為什麼？",
        "q2_growth_from": "2. 未來獲利成長來自哪裡？",
        "q3_market_view": "3. 市場目前的主要預期是什麼？",
        "q4_my_edge": "4. 我的看法與市場有何不同？",
        "q5_priced_in": "5. 目前價格已經反映多少成長？",
        "q6_catalyst": "6. 下一個催化事件是什麼？",
        "q7_wrong_signal": "7. 哪些數據代表我判斷錯誤？",
        "q8_max_loss": "8. 最多能承受多少虧損？",
    }
    return [v for k, v in labels.items() if not plan.get(k)]


def add_trade(payload: dict) -> int:
    shares = float(payload["shares"])
    price = float(payload["price"])
    side = payload["side"]
    gross = shares * price
    fee = round(max(gross * FEE_RATE * FEE_DISCOUNT, 1))
    tax = round(gross * TAX_RATE) if side == "sell" else 0
    row = {
        "plan_id": payload.get("plan_id"),
        "stock_id": payload["stock_id"],
        "date": payload.get("date") or dt.date.today().isoformat(),
        "side": side, "shares": shares, "price": price,
        "fee": payload.get("fee", fee), "tax": payload.get("tax", tax),
        "note": payload.get("note"),
    }
    with engine.begin() as conn:
        if row['plan_id'] is not None and not query_one(conn, 'SELECT id FROM trade_plans WHERE id=:i', i=row['plan_id']):
            raise LookupError('找不到交易計畫')
        result = conn.execute(insert(trades).values(**row))
        return result.inserted_primary_key[0]


def positions() -> list[dict]:
    """目前持倉（平均成本法）＋最新市價未實現損益。"""
    with engine.begin() as conn:
        rows = query_all(conn, """
            SELECT t.*, s.name, s.industry FROM trades t
            LEFT JOIN stocks s ON s.stock_id = t.stock_id
            ORDER BY t.date, t.id""")
        latest = {r["stock_id"]: r for r in query_all(conn, """
            SELECT stock_id, close, date FROM daily_quotes
            WHERE (stock_id, date) IN (
                SELECT stock_id, MAX(date) FROM daily_quotes GROUP BY stock_id)""")}
    pos: dict[str, dict] = {}
    for t in rows:
        p = pos.setdefault(t["stock_id"], {
            "stock_id": t["stock_id"], "name": t.get("name"),
            "industry": t.get("industry"), "shares": 0.0, "cost": 0.0})
        if t["side"] == "buy":
            p["cost"] += t["shares"] * t["price"] + (t["fee"] or 0)
            p["shares"] += t["shares"]
        else:
            if p["shares"] > 0:
                avg = p["cost"] / p["shares"]
                p["cost"] -= avg * t["shares"]
            p["shares"] -= t["shares"]
    out = []
    for p in pos.values():
        if p["shares"] <= 0:
            continue
        avg = p["cost"] / p["shares"]
        quote = latest.get(p["stock_id"]) or {}
        last = quote.get("close")
        mv = last * p["shares"] if last else None
        out.append({
            **p, "avg_cost": round(avg, 2), "last": last, "last_date": quote.get("date"),
            "market_value": round(mv) if mv else None,
            "unrealized": round(mv - p["cost"]) if mv else None,
            "unrealized_pct": round((mv / p["cost"] - 1) * 100, 2) if mv else None,
        })
    return sorted(out, key=lambda x: -(x["market_value"] or 0))


def performance() -> dict:
    """已實現損益統計：勝率、平均賺賠、盈虧比（框架：期望值思維）。"""
    with engine.begin() as conn:
        rows = query_all(conn, "SELECT * FROM trades ORDER BY stock_id, date, id")
    realized: list[dict] = []
    book: dict[str, dict] = {}
    for t in rows:
        b = book.setdefault(t["stock_id"], {"shares": 0.0, "cost": 0.0})
        if t["side"] == "buy":
            b["cost"] += t["shares"] * t["price"] + (t["fee"] or 0)
            b["shares"] += t["shares"]
        else:
            if b["shares"] <= 0:
                continue
            avg = b["cost"] / b["shares"]
            sold = min(t["shares"], b["shares"])
            pnl = (t["price"] - avg) * sold - (t["fee"] or 0) - (t["tax"] or 0)
            realized.append({"stock_id": t["stock_id"], "date": t["date"],
                             "shares": sold, "pnl": round(pnl),
                             "pnl_pct": round((t["price"] / avg - 1) * 100, 2)})
            b["cost"] -= avg * sold
            b["shares"] -= sold
    wins = [r for r in realized if r["pnl"] > 0]
    losses = [r for r in realized if r["pnl"] <= 0]
    avg_win = sum(r["pnl"] for r in wins) / len(wins) if wins else 0
    avg_loss = abs(sum(r["pnl"] for r in losses) / len(losses)) if losses else 0
    return {
        "closed_trades": len(realized),
        "total_pnl": sum(r["pnl"] for r in realized),
        "win_rate": round(len(wins) / len(realized) * 100, 1) if realized else None,
        "avg_win": round(avg_win), "avg_loss": round(avg_loss),
        "profit_factor": round(avg_win / avg_loss, 2) if avg_loss else None,
        "trades": realized[-100:],
    }


def list_plans(status: str | None = None) -> list[dict]:
    sql = """SELECT p.*, s.name FROM trade_plans p
             LEFT JOIN stocks s ON s.stock_id = p.stock_id"""
    if status:
        sql += " WHERE p.status = :st"
    sql += " ORDER BY p.created_at DESC"
    with engine.begin() as conn:
        plans = query_all(conn, sql, st=status) if status else query_all(conn, sql)
    for p in plans:
        p["missing"] = plan_completeness(p)
    return plans


def get_plan(plan_id: int) -> dict | None:
    with engine.begin() as conn:
        return query_one(conn, """SELECT p.*, s.name FROM trade_plans p
                                  LEFT JOIN stocks s ON s.stock_id=p.stock_id
                                  WHERE p.id=:i""", i=plan_id)


def plan_detail(plan_id: int) -> dict:
    """Read the authenticated owner's original answers, including closed plans."""
    plan = get_plan(plan_id)
    if plan is None:
        raise LookupError("找不到交易計畫")
    return {**plan, "missing": plan_completeness(plan),
            "pending": [label for key, label in PLAN_QUESTIONS.items()
                        if str(plan.get(key) or "").startswith("待查證：")]}


def update_plan_status(plan_id: int, status: str) -> None:
    if status not in {"open", "closed", "cancelled"}:
        raise ValueError("計畫狀態必須是 open、closed 或 cancelled")
    with engine.begin() as conn:
        if not query_one(conn, 'SELECT id FROM trade_plans WHERE id=:i', i=plan_id):
            raise LookupError('找不到交易計畫')
        conn.exec_driver_sql("UPDATE trade_plans SET status=? WHERE id=?",
                             (status, plan_id))


def list_trades() -> list[dict]:
    with engine.begin() as conn:
        return query_all(conn, """
            SELECT t.*, s.name FROM trades t
            LEFT JOIN stocks s ON s.stock_id = t.stock_id
            ORDER BY t.date DESC, t.id DESC LIMIT 200""")


# ── 帳戶風險 ────────────────────────────────────────────
# 參考上限：常見的個人交易紀律，畫面上原樣揭露，只提示不擋單。
RISK_LIMITS = {
    "default_risk_pct": 1.0,      # 單筆可虧佔本金
    "heat_pct": 6.0,              # 所有持倉到停損的總風險佔本金
    "single_stock_pct": 20.0,     # 單一個股市值佔本金
    "industry_pct": 40.0,         # 單一產業市值佔本金
}


def latest_risk_setting() -> dict | None:
    """最近一份有記錄本金的計畫快照，作為下一份計畫的預設值。"""
    with engine.begin() as conn:
        return query_one(conn, """
            SELECT id AS plan_id, account_capital, risk_pct, created_at FROM trade_plans
            WHERE account_capital IS NOT NULL
            ORDER BY created_at DESC, id DESC LIMIT 1""")


def risk_overview(capital: float | None = None) -> dict:
    """目前持倉的曝險、到停損的總風險與集中度（唯讀）。

    停損價取該股最近一份「進行中」且有停損價的計畫。沒有停損、沒有報價或
    收盤已跌破停損的持倉，風險列為未知，不計入總風險也不當成 0。
    """
    capital = _optional_positive(capital, "交易本金")
    setting = latest_risk_setting()
    source = "request" if capital else ("latest_plan" if setting else None)
    capital = capital or (setting or {}).get("account_capital")
    with engine.begin() as conn:
        stops: dict[str, dict] = {}
        for plan in query_all(conn, """
                SELECT id, stock_id, stop_price FROM trade_plans
                WHERE status = 'open' AND stop_price IS NOT NULL
                ORDER BY created_at DESC, id DESC"""):
            stops.setdefault(plan["stock_id"], plan)
    pct = (lambda v: round(v / capital * 100, 2) if capital and v is not None else None)
    rows, industries, flags = [], defaultdict(float), []
    total_mv = total_risk = 0.0
    unknown = 0
    for p in positions():
        plan = stops.get(p["stock_id"])
        stop, last = (plan or {}).get("stop_price"), p.get("last")
        if last is None:
            state, risk = "no_price", None
        elif stop is None:
            state, risk = "no_stop", None
        elif last <= stop:
            state, risk = "breached", None
        else:
            state, risk = "ok", round(p["shares"] * (last - stop))
        if risk is None:
            unknown += 1
        else:
            total_risk += risk
        mv = p.get("market_value")
        if mv is not None:
            total_mv += mv
            industries[p.get("industry") or "未分類"] += mv
        rows.append({
            "stock_id": p["stock_id"], "name": p.get("name"), "industry": p.get("industry"),
            "shares": p["shares"], "last": last, "last_date": p.get("last_date"),
            "market_value": mv, "stop_price": stop, "stop_plan_id": (plan or {}).get("id"),
            "risk_to_stop": risk, "risk_pct": pct(risk), "weight_pct": pct(mv), "state": state,
        })
        if state == "breached":
            flags.append(f"{p['stock_id']} 最近收盤 {last:g} 已低於計畫停損 {stop:g}")
        elif state == "no_stop":
            flags.append(f"{p['stock_id']} 沒有進行中計畫的停損價，風險未知")
        if capital and mv is not None and mv / capital * 100 > RISK_LIMITS["single_stock_pct"]:
            flags.append(f"{p['stock_id']} 市值佔本金 {pct(mv)}%，超過參考上限 {RISK_LIMITS['single_stock_pct']:g}%")
    industry_rows = sorted(({"industry": k, "market_value": round(v), "weight_pct": pct(v)}
                            for k, v in industries.items()), key=lambda r: -r["market_value"])
    for r in industry_rows:
        if r["weight_pct"] is not None and r["weight_pct"] > RISK_LIMITS["industry_pct"]:
            flags.append(f"{r['industry']} 產業佔本金 {r['weight_pct']}%，超過參考上限 {RISK_LIMITS['industry_pct']:g}%")
    heat = pct(total_risk) if rows else (0.0 if capital else None)
    if heat is not None and heat > RISK_LIMITS["heat_pct"]:
        flags.append(f"到停損的總風險佔本金 {heat}%，超過參考上限 {RISK_LIMITS['heat_pct']:g}%")
    return {
        "capital": capital, "capital_source": source,
        "default_risk_pct": (setting or {}).get("risk_pct") or RISK_LIMITS["default_risk_pct"],
        "limits": RISK_LIMITS, "positions": rows, "industries": industry_rows,
        "totals": {"market_value": round(total_mv), "open_risk": round(total_risk),
                   "open_risk_pct": heat, "exposure_pct": pct(total_mv) if rows else (0.0 if capital else None),
                   "unknown_risk_count": unknown},
        "flags": flags,
    }


# ── 紀律檢查 ────────────────────────────────────────────
DISCIPLINE_RULES = {
    "entry_tolerance_pct": 2.0,   # 成交均價可高於計畫進場價的容忍度
    "stop_grace_sessions": 1,     # 收盤跌破停損後，最晚幾個交易日內出場
    "basis": "每日收盤價（不含盤中價格）",
}
CHECK_LABELS = {
    "stock_match": "成交股票與計畫一致",
    "plan_first": "先寫計畫再進場",
    "entry": "沒有追價",
    "risk": "實際風險不超過計畫可虧金額",
    "stop": "跌破停損後依計畫出場",
}


def _plan_checks(plan: dict, ts: list[dict], closes: list[dict]) -> list[dict]:
    checks = []

    def add(key, status, detail):
        checks.append({"key": key, "label": CHECK_LABELS[key], "status": status, "detail": detail})

    buys = [t for t in ts if t["side"] == "buy"]
    mismatched = sorted({t["stock_id"] for t in ts if t["stock_id"] != plan["stock_id"]})
    add("stock_match", "fail" if mismatched else "pass",
        f"關聯成交含其他股票：{'、'.join(mismatched)}" if mismatched else f"關聯成交皆為 {plan['stock_id']}")
    ts = [t for t in ts if t["stock_id"] == plan["stock_id"]]
    buys = [t for t in ts if t["side"] == "buy"]
    if not buys:
        return checks
    first_buy = buys[0]["date"]
    created = (plan.get("created_at") or "")[:10]
    if created:
        add("plan_first", "pass" if created <= first_buy else "fail",
            f"計畫 {created}，首次買進 {first_buy}")
    else:
        add("plan_first", "na", "計畫沒有建立日期")
    bought = sum(t["shares"] for t in buys)
    avg_buy = sum(t["shares"] * t["price"] for t in buys) / bought
    entry, stop, max_loss = plan.get("entry_price"), plan.get("stop_price"), plan.get("q8_max_loss")
    if entry:
        diff = (avg_buy / entry - 1) * 100
        ok = diff <= DISCIPLINE_RULES["entry_tolerance_pct"]
        add("entry", "pass" if ok else "fail",
            f"買進均價 {avg_buy:.2f}，計畫進場 {entry:.2f}（{diff:+.1f}%；容忍 +{DISCIPLINE_RULES['entry_tolerance_pct']:g}%）")
    else:
        add("entry", "na", "計畫沒有進場價")
    if stop and max_loss:
        if avg_buy <= stop:
            add("risk", "fail", f"買進均價 {avg_buy:.2f} 不高於停損 {stop:.2f}")
        else:
            risk = bought * (avg_buy - stop)
            add("risk", "pass" if risk <= max_loss + 1 else "fail",
                f"買進 {bought:,.0f} 股 ×（{avg_buy:.2f} − {stop:.2f}）＝ {risk:,.0f} 元；計畫上限 {max_loss:,.0f} 元")
    else:
        add("risk", "na", "計畫缺少停損價或可虧金額")
    if not stop:
        add("stop", "na", "計畫沒有停損價")
        return checks

    def held_after(day):
        return sum(t["shares"] if t["side"] == "buy" else -t["shares"] for t in ts if t["date"] <= day)

    sessions = [c for c in closes if c["date"] >= first_buy and c["close"] is not None]
    breach = next((i for i, c in enumerate(sessions)
                   if c["close"] < stop and held_after(c["date"]) > 0), None)
    if breach is None:
        add("stop", "na", f"持有期間收盤未跌破停損 {stop:.2f}")
        return checks
    grace = DISCIPLINE_RULES["stop_grace_sessions"]
    day = sessions[breach]["date"]
    deadline = sessions[breach + grace]["date"] if breach + grace < len(sessions) else None
    if deadline is None:
        add("stop", "pending", f"{day} 收盤 {sessions[breach]['close']:g} 跌破停損 {stop:.2f}；"
            f"出場期限尚未到（{grace} 個交易日內）")
    else:
        still = held_after(deadline)
        add("stop", "fail" if still > 0 else "pass",
            f"{day} 收盤 {sessions[breach]['close']:g} 跌破停損 {stop:.2f}；"
            + (f"{deadline} 收盤後仍持有 {still:,.0f} 股" if still > 0 else f"已於 {deadline} 前出場"))
    return checks


def discipline() -> dict:
    """比對實際成交與原始計畫：先計畫後進場、追價、風險、停損執行（唯讀）。"""
    with engine.begin() as conn:
        all_trades = query_all(conn, """
            SELECT t.*, s.name FROM trades t LEFT JOIN stocks s ON s.stock_id = t.stock_id
            ORDER BY t.date, t.id""")
        plans = {p["id"]: p for p in query_all(conn, """
            SELECT p.*, s.name FROM trade_plans p LEFT JOIN stocks s ON s.stock_id = p.stock_id""")}
        by_plan: dict[int, list] = defaultdict(list)
        for t in all_trades:
            if t["plan_id"] in plans:
                by_plan[t["plan_id"]].append(t)
        closes = {}
        for pid, ts in by_plan.items():
            sid = plans[pid]["stock_id"]
            if sid not in closes:
                closes[sid] = query_all(conn, """SELECT date, close FROM daily_quotes
                    WHERE stock_id = :s AND date >= :d ORDER BY date""", s=sid, d=ts[0]["date"])
    out, tally = [], defaultdict(lambda: {"pass": 0, "fail": 0})
    for pid, ts in sorted(by_plan.items(), key=lambda kv: kv[1][0]["date"], reverse=True):
        plan = plans[pid]
        checks = _plan_checks(plan, ts, closes.get(plan["stock_id"], []))
        for c in checks:
            if c["status"] in ("pass", "fail"):
                tally[c["key"]][c["status"]] += 1
        out.append({"plan_id": pid, "stock_id": plan["stock_id"], "name": plan.get("name"),
                    "created_at": plan.get("created_at"), "status": plan.get("status"),
                    "trade_count": len(ts), "checks": checks,
                    "failed": sum(c["status"] == "fail" for c in checks)})
    buys = [t for t in all_trades if t["side"] == "buy"]
    unplanned = [t for t in buys if t["plan_id"] not in plans]
    passed = sum(v["pass"] for v in tally.values())
    evaluated = passed + sum(v["fail"] for v in tally.values())
    return {
        "rules": DISCIPLINE_RULES,
        "summary": {
            "evaluated_checks": evaluated, "passed_checks": passed,
            "compliance_pct": round(passed / evaluated * 100, 1) if evaluated else None,
            "buy_trades": len(buys), "planned_buys": len(buys) - len(unplanned),
            "planned_buy_pct": round((len(buys) - len(unplanned)) / len(buys) * 100, 1) if buys else None,
            "by_check": [{"key": k, "label": CHECK_LABELS[k], **tally[k]} for k in CHECK_LABELS if k in tally],
        },
        "plans": out,
        "unplanned_buys": [{"id": t["id"], "date": t["date"], "stock_id": t["stock_id"], "name": t.get("name"),
                            "shares": t["shares"], "price": t["price"]} for t in reversed(unplanned)][:50],
    }
