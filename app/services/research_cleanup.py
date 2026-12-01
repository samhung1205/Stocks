"""Explicit, owner-scoped retirement of unreferenced archived research containers.

research-retention/1 adds a separate permanent-delete operation; ordinary DELETE
still archives. Immutable freeze/OOS evidence and its provenance are never
deleted or detached. Preview and purge use the same policy. A purge acquires
SQLite's writer reservation before rechecking its preview and deleting children
before parents, so concurrent writers cannot introduce an unchecked reference.
No scheduled deletion, market-data writes, VACUUM, or system-scope reads.
"""
from __future__ import annotations

import hashlib
import json

from sqlalchemy import delete

from app.db import engine, query_all, query_one
from app.db import tables as t

CONTRACT = "research-retention/1"
_ROOTS = {"strategy": t.strategies, "portfolio": t.strategy_portfolios}


def _count(conn, table, where, resource_id):
    # Identifiers/predicates are fixed by this module, never request values.
    return query_one(conn, f"SELECT COUNT(*) n FROM {table} WHERE {where}", i=resource_id)["n"]


def _preview(conn, kind, resource_id):
    if kind not in _ROOTS:
        raise ValueError("unknown research container")
    root = _ROOTS[kind]
    row = query_one(conn, f"SELECT * FROM {root.name} WHERE id=:i", i=resource_id)
    if not row:
        raise LookupError("找不到此研究項目")
    blockers = []
    if not row["archived"]:
        blockers.append("請先封存此項目，再檢查永久刪除。")
    if kind == "strategy":
        version_ids = "SELECT id FROM strategy_versions WHERE strategy_id=:i"
        run_where = f"(strategy_id=:i OR version_id IN ({version_ids}))"
        run_ids = f"SELECT id FROM backtest_runs WHERE {run_where}"
        counts = {
            "versions": _count(conn, "strategy_versions", "strategy_id=:i", resource_id),
            "runs": _count(conn, "backtest_runs", run_where, resource_id),
            "equity_points": _count(conn, "backtest_equity", f"run_id IN ({run_ids})", resource_id),
            "trades": _count(conn, "backtest_trades", f"run_id IN ({run_ids})", resource_id),
        }
        references = {}
        for table, label in (("optimization_jobs", "參數穩健性研究"),
                             ("walkforward_jobs", "樣本外驗證研究"),
                             ("wf_candidate_freezes", "已凍結候選證據"),
                             ("strategy_portfolio_components", "投資組合版本元件")):
            n = _count(conn, table, f"strategy_id=:i OR strategy_version_id IN ({version_ids})", resource_id)
            references[table] = n
            if n:
                blockers.append(f"仍有 {n} 筆{label}引用此策略，須保留來源與歷史證據。")
        # Stored component snapshots remain references even if a component row
        # was removed by old/imported data. Do not silently orphan a past run.
        snapshots = query_all(conn, "SELECT components_json FROM portfolio_research_runs")
        owned_version_ids = {v["id"] for v in query_all(conn, "SELECT id FROM strategy_versions WHERE strategy_id=:i", i=resource_id)}
        snapshot_refs = 0
        for snapshot in snapshots:
            try:
                components = json.loads(snapshot["components_json"])
                if not isinstance(components, list) or any(not isinstance(c, dict) or
                        type(c.get("strategy_id")) is not int or type(c.get("strategy_version_id")) is not int
                        for c in components):
                    raise ValueError("invalid component snapshot")
                if any(c["strategy_id"] == resource_id or c["strategy_version_id"] in owned_version_ids for c in components):
                    snapshot_refs += 1
            except (ValueError, TypeError, AttributeError):
                blockers.append("有投資組合研究的來源快照無法確認，暫不允許刪除策略。")
                break
        references["portfolio_research_runs"] = snapshot_refs
        if snapshot_refs:
            blockers.append(f"仍有 {snapshot_refs} 筆投資組合研究快照引用此策略。")
        active = _count(conn, "backtest_runs", run_where + " AND status IN ('queued','running')", resource_id)
    else:
        version_ids = "SELECT id FROM strategy_portfolio_versions WHERE portfolio_id=:i"
        run_where = f"(portfolio_id=:i OR portfolio_version_id IN ({version_ids}))"
        run_ids = f"SELECT id FROM portfolio_research_runs WHERE {run_where}"
        counts = {
            "versions": _count(conn, "strategy_portfolio_versions", "portfolio_id=:i", resource_id),
            "components": _count(conn, "strategy_portfolio_components", f"portfolio_version_id IN ({version_ids})", resource_id),
            "runs": _count(conn, "portfolio_research_runs", run_where, resource_id),
            "equity_points": _count(conn, "portfolio_research_equity", f"run_id IN ({run_ids})", resource_id),
            "rebalances": _count(conn, "portfolio_research_rebalances", f"run_id IN ({run_ids})", resource_id),
        }
        pins = query_one(conn, "SELECT COUNT(*) n FROM finance_targets WHERE strategy_portfolio_id=:i "
                         f"OR portfolio_version_id IN ({version_ids}) OR research_run_id IN ({run_ids}) "
                         "OR stock_id=:key", i=resource_id, key=f"portfolio:{resource_id}")["n"]
        references = {"finance_targets": pins}
        if pins:
            blockers.append(f"仍有 {pins} 筆財務規劃目標引用此組合，請先在財務規劃移除或更換來源。")
        active = _count(conn, "portfolio_research_runs", run_where + " AND status IN ('queued','running')", resource_id)
    if active:
        blockers.append(f"仍有 {active} 筆研究排隊或執行中，請待工作結束後再刪除。")
    result = {"contract": CONTRACT, "kind": kind, "id": resource_id, "name": row["name"],
              "archived": bool(row["archived"]), "counts": counts, "references": references,
              "can_delete": not blockers, "blockers": blockers}
    result["preview_token"] = hashlib.sha256(json.dumps(
        {**result, "updated_at": row["updated_at"]}, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    return result


def deletion_preview(kind: str, resource_id: int) -> dict:
    with engine.connect() as conn:
        conn.exec_driver_sql("BEGIN")
        return _preview(conn, kind, resource_id)


def permanently_delete(kind: str, resource_id: int, payload: dict) -> dict:
    with engine.connect() as conn:
        conn.exec_driver_sql("BEGIN IMMEDIATE")
        try:
            preview = _preview(conn, kind, resource_id)
            if not preview["can_delete"]:
                raise RuntimeError("；".join(preview["blockers"]))
            if payload.get("confirm_name") != preview["name"]:
                raise ValueError("確認名稱不符，未刪除資料。")
            if payload.get("preview_token") != preview["preview_token"]:
                raise RuntimeError("資料已變更，請關閉並重新開啟刪除視窗，檢查最新範圍。")
            if kind == "strategy":
                versions = query_all(conn, "SELECT id FROM strategy_versions WHERE strategy_id=:i", i=resource_id)
                version_ids = [v["id"] for v in versions]
                runs = query_all(conn, "SELECT id FROM backtest_runs WHERE strategy_id=:i OR version_id IN "
                                 "(SELECT id FROM strategy_versions WHERE strategy_id=:i)", i=resource_id)
                run_ids = [r["id"] for r in runs]
                children = ((t.backtest_equity, "run_id", run_ids), (t.backtest_trades, "run_id", run_ids),
                            (t.backtest_runs, "id", run_ids), (t.strategy_versions, "id", version_ids))
            else:
                versions = query_all(conn, "SELECT id FROM strategy_portfolio_versions WHERE portfolio_id=:i", i=resource_id)
                version_ids = [v["id"] for v in versions]
                runs = query_all(conn, "SELECT id FROM portfolio_research_runs WHERE portfolio_id=:i OR portfolio_version_id IN "
                                 "(SELECT id FROM strategy_portfolio_versions WHERE portfolio_id=:i)", i=resource_id)
                run_ids = [r["id"] for r in runs]
                children = ((t.portfolio_research_equity, "run_id", run_ids),
                            (t.portfolio_research_rebalances, "run_id", run_ids),
                            (t.portfolio_research_runs, "id", run_ids),
                            (t.strategy_portfolio_components, "portfolio_version_id", version_ids),
                            (t.strategy_portfolio_versions, "id", version_ids))
            for table, key, ids in children:
                # Bound chunks avoid SQLite parameter limits on large histories.
                for start in range(0, len(ids), 400):
                    conn.execute(delete(table).where(table.c[key].in_(ids[start:start + 400])))
            conn.execute(delete(_ROOTS[kind]).where(_ROOTS[kind].c.id == resource_id))
            conn.commit()
        except BaseException:
            conn.rollback()
            raise
    return {"deleted": True, "kind": kind, "id": resource_id, "counts": preview["counts"]}
