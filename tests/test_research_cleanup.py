"""Retirement policy on temporary SQLite, including ownership and atomic failure."""
import json
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, insert, update

from app import config, identity
from app.api import routes
from app.db import query_one
from app.db import tables as t
from app.db.migrations import migrate
from app.services import research_cleanup as cleanup, strategy_lab as lab
from app.services import portfolio_lab
from app.services.finance import service as finance


class CleanupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.engine = create_engine("sqlite:///" + str(Path(self.tmp.name) / "cleanup.db"))
        self.stack = ExitStack()
        self.stack.enter_context(patch.object(config, "AUTH_MODE", "basic"))
        for module in (cleanup, lab, portfolio_lab, finance):
            self.stack.enter_context(patch.object(module, "engine", self.engine))
        migrate(self.engine)
        self.strategy = lab.create_strategy({"name": "試作策略", "template_key": "momentum_trend"})
        self.sid = self.strategy["id"]

    def tearDown(self):
        self.engine.dispose()
        self.stack.close()
        self.tmp.cleanup()

    def preview(self, kind="strategy", resource_id=None):
        return cleanup.deletion_preview(kind, resource_id or self.sid)

    def purge(self, preview):
        return cleanup.permanently_delete(preview["kind"], preview["id"], {
            "confirm_name": preview["name"], "preview_token": preview["preview_token"]})

    def count(self, table):
        with self.engine.connect() as conn:
            return query_one(conn, f"SELECT COUNT(*) n FROM {table}")["n"]

    def add_run(self, status="completed", run_id="r"):
        with self.engine.begin() as conn:
            conn.execute(insert(t.backtest_runs).values(id=run_id, strategy_id=self.sid,
                version_id=self.strategy["latest_version"]["id"], status=status,
                config_hash=run_id, request_json="{}"))
            conn.execute(insert(t.backtest_equity).values(run_id=run_id, date="2026-11-30", net_equity=100))
            conn.execute(insert(t.backtest_trades).values(run_id=run_id, kind="fill", seq=0, payload_json="{}"))

    def add_portfolio(self, status="completed"):
        with self.engine.begin() as conn:
            pid = conn.execute(insert(t.strategy_portfolios).values(name="試作組合", archived=1)).inserted_primary_key[0]
            vid = conn.execute(insert(t.strategy_portfolio_versions).values(portfolio_id=pid,
                version_no=1, allocation_method="equal_weight", allocation_config_json="{}",
                no_candidate_policy="cash_hold", rebalance_json="{}", constraints_json="{}",
                execution_json="{}", definition_hash="p")).inserted_primary_key[0]
            component = {"strategy_id": self.sid, "strategy_version_id": self.strategy["latest_version"]["id"],
                         "strategy_version_no": 1, "walkforward_job_id": "source"}
            conn.execute(insert(t.strategy_portfolio_components).values(portfolio_version_id=vid, **component))
            conn.execute(insert(t.portfolio_research_runs).values(id="p-run", portfolio_id=pid,
                portfolio_version_id=vid, status=status, request_json="{}", components_json=json.dumps([component]),
                allocation_method="equal_weight", allocation_config_json="{}", no_candidate_policy="cash_hold",
                constraints_json="{}", execution_json="{}"))
            conn.execute(insert(t.portfolio_research_equity).values(run_id="p-run", date="2026-11-30", total_equity=100))
            conn.execute(insert(t.portfolio_research_rebalances).values(run_id="p-run", date="2026-11-30", payload_json="{}"))
        return pid, vid

    def test_archive_is_still_soft_and_active_item_cannot_be_purged(self):
        self.add_run()
        p = self.preview()
        self.assertFalse(p["can_delete"])
        with self.assertRaises(RuntimeError): self.purge(p)
        lab.archive_strategy(self.sid)
        self.assertEqual(self.count("backtest_equity"), 1)
        self.assertTrue(self.preview()["can_delete"])

    def test_unused_archived_strategy_deletes_children_and_only_itself(self):
        self.add_run()
        lab.create_strategy({"name": "保留策略", "template_key": "momentum_trend"})
        lab.archive_strategy(self.sid)
        p = self.preview()
        self.assertEqual(p["counts"], {"versions": 1, "runs": 1, "equity_points": 1, "trades": 1})
        self.assertTrue(self.purge(p)["deleted"])
        for table in ("backtest_runs", "backtest_equity", "backtest_trades"):
            self.assertEqual(self.count(table), 0)
        self.assertEqual(self.count("strategies"), 1)
        self.assertEqual(self.count("strategy_versions"), 1)
        with self.assertRaises(LookupError): self.preview()

    def test_explicit_name_and_fresh_preview_required(self):
        lab.archive_strategy(self.sid)
        p = self.preview()
        with self.assertRaises(ValueError):
            cleanup.permanently_delete("strategy", self.sid, {"confirm_name": "錯誤", "preview_token": p["preview_token"]})
        self.add_run()
        with self.assertRaisesRegex(RuntimeError, "資料已變更"): self.purge(p)
        self.assertEqual(self.count("strategies"), 1)

    def test_active_backtest_is_blocked_even_after_preview(self):
        lab.archive_strategy(self.sid)
        p = self.preview()
        self.add_run("queued")
        with self.assertRaisesRegex(RuntimeError, "排隊或執行中"): self.purge(p)
        self.assertEqual(self.count("backtest_runs"), 1)

    def test_run_prepared_before_purge_cannot_insert_an_orphan_after_it(self):
        def purge_during_preparation(*_args):
            lab.archive_strategy(self.sid)
            self.purge(self.preview())
            return {}
        with patch.object(lab, "_resolve_universe", return_value=(["1101"], {})), \
             patch.object(lab, "data_fingerprint", side_effect=purge_during_preparation):
            with self.assertRaisesRegex(RuntimeError, "來源策略或版本已刪除"):
                lab.create_run(self.sid, {"start": "2025-01-01", "end": "2025-02-01"})
        self.assertEqual(self.count("backtest_runs"), 0)

    def test_optimization_provenance_blocks_deletion(self):
        lab.archive_strategy(self.sid)
        with self.engine.begin() as conn:
            conn.execute(insert(t.optimization_jobs).values(id="o", template_key="momentum_trend",
                status="failed", job_hash="o", objective="sharpe", request_json="{}", strategy_id=self.sid))
        self.assertFalse(self.preview()["can_delete"])
        with self.assertRaisesRegex(RuntimeError, "參數穩健性"): self.purge(self.preview())

    def test_frozen_evidence_is_never_deleted_or_its_trigger_disabled(self):
        lab.archive_strategy(self.sid)
        with self.engine.begin() as conn:
            conn.execute(insert(t.wf_candidate_freezes).values(id="f", job_id="o", template_key="momentum_trend",
                objective="sharpe", train_start="2024-01-01", train_end="2025-01-01", rule_version="wf-freeze/f0.5/2",
                region_json="[]", candidate_digest="f", created_at="2026-12-01", strategy_id=self.sid))
        with self.assertRaisesRegex(RuntimeError, "已凍結候選"): self.purge(self.preview())
        self.assertEqual(self.count("wf_candidate_freezes"), 1)
        with self.engine.connect() as conn:
            self.assertIsNotNone(query_one(conn, "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_wf_freeze_no_delete'"))

    def test_all_portfolio_versions_and_run_snapshots_are_references(self):
        self.add_portfolio()
        lab.archive_strategy(self.sid)
        p = self.preview()
        self.assertEqual(p["references"]["strategy_portfolio_components"], 1)
        self.assertEqual(p["references"]["portfolio_research_runs"], 1)
        self.assertFalse(p["can_delete"])

    def test_unreferenced_portfolio_can_be_removed_without_touching_source(self):
        pid, _ = self.add_portfolio()
        p = self.preview("portfolio", pid)
        self.assertTrue(p["can_delete"])
        self.purge(p)
        for table in ("strategy_portfolios", "strategy_portfolio_versions", "strategy_portfolio_components",
                      "portfolio_research_runs", "portfolio_research_equity", "portfolio_research_rebalances"):
            self.assertEqual(self.count(table), 0)
        self.assertEqual(self.count("strategies"), 1)

    def test_invalid_component_snapshot_fails_closed(self):
        self.add_portfolio()
        with self.engine.begin() as conn:
            conn.execute(update(t.portfolio_research_runs).values(components_json="broken"))
        lab.archive_strategy(self.sid)
        with self.assertRaisesRegex(RuntimeError, "快照無法確認"): self.purge(self.preview())

    def test_planner_prepared_before_portfolio_purge_cannot_save_a_dangling_pin(self):
        pid, vid = self.add_portfolio()
        def prepared_before_purge(_target):
            self.purge(self.preview("portfolio", pid))
            return {"source_type": "strategy_portfolio", "strategy_portfolio_id": pid,
                    "portfolio_version_id": vid, "research_run_id": None, "stock_id": f"portfolio:{pid}"}
        with patch.object(finance, "_prepare_target", side_effect=prepared_before_purge):
            with self.assertRaises(ValueError):
                finance.save_profile({"name": "late planner", "targets": [{"source_type": "strategy_portfolio"}]})
        self.assertEqual(self.count("finance_profiles"), 0)
        self.assertEqual(self.count("finance_targets"), 0)

    def test_portfolio_running_job_is_blocked(self):
        pid, _ = self.add_portfolio("running")
        with self.assertRaisesRegex(RuntimeError, "排隊或執行中"): self.purge(self.preview("portfolio", pid))

    def test_planner_pin_blocks_portfolio_even_when_disabled(self):
        pid, vid = self.add_portfolio()
        with self.engine.begin() as conn:
            profile = conn.execute(insert(t.finance_profiles).values(name="規劃")).inserted_primary_key[0]
            conn.execute(insert(t.finance_targets).values(profile_id=profile, stock_id=f"portfolio:{pid}",
                source_type="strategy_portfolio", strategy_portfolio_id=pid, portfolio_version_id=vid,
                research_run_id="p-run", enabled=0))
        with self.assertRaisesRegex(RuntimeError, "財務規劃目標"): self.purge(self.preview("portfolio", pid))
        self.assertEqual(self.count("finance_targets"), 1)

    def test_failed_parent_delete_rolls_back_every_child(self):
        self.add_run()
        lab.archive_strategy(self.sid)
        p = self.preview()
        def fail(_conn, _cursor, statement, _parameters, _context, _executemany):
            if statement.startswith("DELETE FROM strategies"):
                raise RuntimeError("simulated write failure")
        event.listen(self.engine, "before_cursor_execute", fail)
        try:
            with self.assertRaisesRegex(RuntimeError, "simulated"): self.purge(p)
        finally:
            event.remove(self.engine, "before_cursor_execute", fail)
        self.assertEqual(self.count("backtest_equity"), 1)
        self.assertEqual(self.count("strategy_versions"), 1)

    def test_admin_cannot_preview_or_delete_another_owners_container(self):
        lab.archive_strategy(self.sid)
        p = self.preview()
        with patch.object(config, "AUTH_MODE", "accounts"), identity.actor_scope(identity.Actor(2, "admin2", "admin")):
            with self.assertRaises(LookupError): self.preview()
            with self.assertRaises(LookupError): self.purge(p)
        self.assertEqual(self.count("strategies"), 1)

    def test_routes_preserve_archive_and_translate_conflicts(self):
        app = FastAPI()
        app.include_router(routes.router)
        with TestClient(app) as client:
            base = f"/api/strategy-lab/strategies/{self.sid}"
            p = client.get(base + "/deletion-preview").json()
            self.assertEqual(client.post(base + "/permanent-delete", json={}).status_code, 409)
            self.assertEqual(client.delete(base).status_code, 200)
            p = client.get(base + "/deletion-preview").json()
            self.assertEqual(client.post(base + "/permanent-delete", json={"confirm_name": p["name"], "preview_token": p["preview_token"]}).status_code, 200)
            self.assertEqual(client.get(base + "/deletion-preview").status_code, 404)
