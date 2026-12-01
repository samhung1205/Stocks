"""Journal evidence drafting and original-plan readback, using isolated SQLite."""
import datetime as dt
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import create_engine

from app import config
from app.db import query_one, upsert_many
from app.db import tables as t
from app.db.migrations import migrate
from app.services import alerts, journal, stock_view


class JournalAssistantTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.engine = create_engine('sqlite:///' + str(Path(self.tmp.name) / 'journal.db'))
        self.stack = ExitStack()
        self.stack.enter_context(patch.object(config, 'AUTH_MODE', 'basic'))
        for module in (journal, stock_view, alerts):
            self.stack.enter_context(patch.object(module, 'engine', self.engine))
        migrate(self.engine)
        days = [(dt.date(2026, 1, 1) + dt.timedelta(days=i)).isoformat() for i in range(70)]
        with self.engine.begin() as conn:
            upsert_many(conn, t.stocks, [{'stock_id': '2330', 'name': '展示公司'}])
            upsert_many(conn, t.daily_quotes, [
                {'stock_id': '2330', 'date': day, 'close': 100 + i,
                 'high': 101 + i, 'low': 99 + i, 'volume': 10000}
                for i, day in enumerate(days)])
            upsert_many(conn, t.valuations, [
                {'stock_id': '2330', 'date': days[-1], 'pe': 20, 'dividend_yield': 2}])
            upsert_many(conn, t.month_revenue, [
                {'stock_id': '2330', 'ym': '2026-02', 'yoy': 15, 'revenue': 100000000}])
            upsert_many(conn, t.financials, [
                {'stock_id': '2330', 'quarter': '2025Q4', 'eps': 4.5, 'op_cashflow': 200000000}])

    def tearDown(self):
        self.stack.close()
        self.engine.dispose()
        self.tmp.cleanup()

    def test_draft_contains_observed_dates_and_explicit_unknowns(self):
        draft = journal.draft_plan('2330', 'growth')
        self.assertEqual(draft['assistant_mode'], 'local_evidence')
        self.assertEqual(draft['entry_price'], 169)
        self.assertLess(draft['stop_price'], draft['entry_price'])
        self.assertEqual(len(draft['questions']), 7)
        self.assertIn('2026-02', draft['q2_growth_from'])
        self.assertIn('+15.0%', draft['q2_growth_from'])
        self.assertTrue(draft['q3_market_view'].startswith('待查證：'))
        self.assertTrue(draft['q4_my_edge'].startswith('待查證：'))
        self.assertTrue(draft['q6_catalyst'].startswith('待查證：'))
        self.assertNotIn('q8_max_loss', draft)
        self.assertNotIn('target_price', draft)
        self.assertTrue(any(f['as_of'] == '2025Q4' for f in draft['evidence']))

    def test_drafting_does_not_create_or_modify_private_plans(self):
        pid = journal.create_plan({'stock_id': '2330', 'q1_reason': '我的原始判斷'})
        journal.draft_plan('2330')
        with self.engine.connect() as conn:
            self.assertEqual(query_one(conn, 'SELECT COUNT(*) n FROM trade_plans')['n'], 1)
        self.assertEqual(journal.get_plan(pid)['q1_reason'], '我的原始判斷')

    def test_missing_stock_and_unknown_focus_are_explicit_errors(self):
        with self.assertRaises(LookupError):
            journal.draft_plan('999999')
        with self.assertRaises(ValueError):
            journal.draft_plan('2330', 'guaranteed_return')

    def test_sparse_data_stays_unknown_without_inventing_prices(self):
        with self.engine.begin() as conn:
            upsert_many(conn, t.stocks, [{'stock_id': '2317', 'name': '無資料公司'}])
        draft = journal.draft_plan('2317')
        self.assertEqual(draft['evidence'], [])
        self.assertIsNone(draft['entry_price'])
        self.assertIsNone(draft['stop_price'])
        for key in ('q2_growth_from', 'q5_priced_in', 'q7_wrong_signal'):
            self.assertTrue(draft[key].startswith('待查證：'))

    def test_ma_above_close_is_not_suggested_as_a_long_stop(self):
        with patch.object(stock_view, 'technical_summary', return_value={'ma60': 200}):
            self.assertIsNone(journal.draft_plan('2330')['stop_price'])

    def test_closed_plan_readback_preserves_original_answers(self):
        draft = journal.draft_plan('2330')
        payload = {key: draft[key] for key in journal.PLAN_QUESTIONS}
        pid = journal.create_plan({'stock_id': '2330', 'q8_max_loss': 1000, **payload})
        journal.update_plan_status(pid, 'closed')
        detail = journal.plan_detail(pid)
        self.assertEqual(detail['status'], 'closed')
        self.assertEqual(detail['name'], '展示公司')
        self.assertEqual(detail['missing'], [])
        self.assertIn('市場目前的預期', detail['pending'])
        for key, value in payload.items():
            self.assertEqual(detail[key], value)
        self.assertEqual(len(journal.list_plans('closed')), 1)
        self.assertEqual(journal.list_plans('open'), [])

    def test_missing_plan_and_invalid_status_do_not_silently_succeed(self):
        with self.assertRaises(LookupError):
            journal.plan_detail(999999)
        pid = journal.create_plan({'stock_id': '2330'})
        with self.assertRaises(ValueError):
            journal.update_plan_status(pid, 'made_up')
        self.assertEqual(journal.get_plan(pid)['status'], 'open')


class JournalRiskDisciplineTests(unittest.TestCase):
    """Account risk and plan-vs-trade discipline: read-only, unknowns stay unknown."""
    setUp = JournalAssistantTests.setUp
    tearDown = JournalAssistantTests.tearDown

    def _plan(self, created='2026-01-01T09:00:00', **fields):
        pid = journal.create_plan({'stock_id': '2330', **fields})
        with self.engine.begin() as conn:
            conn.exec_driver_sql('UPDATE trade_plans SET created_at=? WHERE id=?', (created, pid))
        return pid

    def test_plan_saves_risk_snapshot_and_rejects_invalid_values(self):
        pid = self._plan(account_capital=1_000_000, risk_pct=1.5)
        plan = journal.get_plan(pid)
        self.assertEqual((plan['account_capital'], plan['risk_pct']), (1_000_000, 1.5))
        self.assertEqual(journal.latest_risk_setting()['account_capital'], 1_000_000)
        for bad in ({'risk_pct': 0}, {'risk_pct': 150}, {'account_capital': -1}, {'account_capital': 'x'}):
            with self.assertRaises(ValueError):
                journal.create_plan({'stock_id': '2330', **bad})
        self.assertIsNone(journal.get_plan(self._plan())['account_capital'])

    def test_risk_overview_uses_open_plan_stop_and_keeps_missing_stop_unknown(self):
        self._plan(account_capital=1_000_000, risk_pct=1, stop_price=150, entry_price=160)
        journal.add_trade({'stock_id': '2330', 'side': 'buy', 'shares': 1000, 'price': 160, 'date': '2026-02-01'})
        with self.engine.begin() as conn:
            upsert_many(conn, t.stocks, [{'stock_id': '2317', 'name': '無停損公司', 'industry': '電子'}])
            upsert_many(conn, t.daily_quotes, [{'stock_id': '2317', 'date': '2026-03-11', 'close': 50}])
        journal.add_trade({'stock_id': '2317', 'side': 'buy', 'shares': 2000, 'price': 50, 'date': '2026-02-01'})
        r = journal.risk_overview()
        self.assertEqual(r['capital_source'], 'latest_plan')
        rows = {p['stock_id']: p for p in r['positions']}
        # last close 169 (day 70) − stop 150 = 19 × 1000 shares
        self.assertEqual(rows['2330']['risk_to_stop'], 19000)
        self.assertEqual(rows['2330']['state'], 'ok')
        self.assertIsNone(rows['2317']['risk_to_stop'])
        self.assertEqual(rows['2317']['state'], 'no_stop')
        self.assertEqual(r['totals']['open_risk'], 19000)
        self.assertEqual(r['totals']['open_risk_pct'], 1.9)
        self.assertEqual(r['totals']['unknown_risk_count'], 1)
        self.assertTrue(any('2317' in f and '風險未知' in f for f in r['flags']))
        # 2330 is 169,000 / 1,000,000 = 16.9% (< 20%); halve capital to breach the reference limit
        small = journal.risk_overview(500_000)
        self.assertEqual(small['capital_source'], 'request')
        self.assertTrue(any('2330' in f and '超過參考上限' in f for f in small['flags']))
        with self.assertRaises(ValueError):
            journal.risk_overview(-5)

    def test_risk_overview_without_capital_reports_amounts_but_no_percentages(self):
        journal.add_trade({'stock_id': '2330', 'side': 'buy', 'shares': 1000, 'price': 160, 'date': '2026-02-01'})
        r = journal.risk_overview()
        self.assertIsNone(r['capital'])
        self.assertIsNone(r['totals']['open_risk_pct'])
        self.assertIsNone(r['positions'][0]['weight_pct'])

    def test_discipline_flags_chasing_oversizing_and_unplanned_buys(self):
        pid = self._plan(entry_price=150, stop_price=120, q8_max_loss=10000)
        # bought 2,000 at 160: +6.7% above plan, risk 2000 × 40 = 80,000 > 10,000
        journal.add_trade({'stock_id': '2330', 'side': 'buy', 'shares': 2000, 'price': 160,
                           'date': '2026-02-01', 'plan_id': pid})
        journal.add_trade({'stock_id': '2330', 'side': 'buy', 'shares': 1000, 'price': 165, 'date': '2026-02-05'})
        d = journal.discipline()
        checks = {c['key']: c for c in d['plans'][0]['checks']}
        self.assertEqual(checks['plan_first']['status'], 'pass')
        self.assertEqual(checks['entry']['status'], 'fail')
        self.assertEqual(checks['risk']['status'], 'fail')
        self.assertEqual(checks['stop']['status'], 'na')  # closes 131→169 never breached 120
        self.assertEqual(d['summary']['buy_trades'], 2)
        self.assertEqual(d['summary']['planned_buy_pct'], 50.0)
        self.assertEqual(len(d['unplanned_buys']), 1)
        self.assertEqual(d['summary']['compliance_pct'], 50.0)  # stock_match + plan_first pass of 4

    def test_discipline_stop_execution_uses_daily_closes_with_grace_session(self):
        with self.engine.begin() as conn:
            upsert_many(conn, t.stocks, [{'stock_id': '2603', 'name': '停損測試'}])
            upsert_many(conn, t.daily_quotes, [
                {'stock_id': '2603', 'date': d, 'close': c} for d, c in
                [('2026-03-02', 100), ('2026-03-03', 95), ('2026-03-04', 89), ('2026-03-05', 88), ('2026-03-06', 87)]])
        honored = journal.create_plan({'stock_id': '2603', 'stop_price': 90, 'entry_price': 100})
        ignored = journal.create_plan({'stock_id': '2603', 'stop_price': 90, 'entry_price': 100})
        with self.engine.begin() as conn:
            conn.exec_driver_sql("UPDATE trade_plans SET created_at='2026-03-01T09:00:00'")
        for pid in (honored, ignored):
            journal.add_trade({'stock_id': '2603', 'side': 'buy', 'shares': 1000, 'price': 100,
                               'date': '2026-03-02', 'plan_id': pid})
        # breach close 03-04; one grace session → must be out by 03-05
        journal.add_trade({'stock_id': '2603', 'side': 'sell', 'shares': 1000, 'price': 88,
                           'date': '2026-03-05', 'plan_id': honored})
        plans = {p['plan_id']: {c['key']: c for c in p['checks']} for p in journal.discipline()['plans']}
        self.assertEqual(plans[honored]['stop']['status'], 'pass')
        self.assertEqual(plans[ignored]['stop']['status'], 'fail')
        self.assertIn('2026-03-04', plans[ignored]['stop']['detail'])

    def test_discipline_breach_on_latest_session_is_pending_not_failed(self):
        with self.engine.begin() as conn:
            upsert_many(conn, t.stocks, [{'stock_id': '2603', 'name': '停損測試'}])
            upsert_many(conn, t.daily_quotes, [
                {'stock_id': '2603', 'date': '2026-03-02', 'close': 100},
                {'stock_id': '2603', 'date': '2026-03-03', 'close': 85}])
        pid = journal.create_plan({'stock_id': '2603', 'stop_price': 90})
        with self.engine.begin() as conn:
            conn.exec_driver_sql("UPDATE trade_plans SET created_at='2026-03-01T09:00:00'")
        journal.add_trade({'stock_id': '2603', 'side': 'buy', 'shares': 1000, 'price': 100,
                           'date': '2026-03-02', 'plan_id': pid})
        d = journal.discipline()
        stop = {c['key']: c for c in d['plans'][0]['checks']}['stop']
        self.assertEqual(stop['status'], 'pending')
        self.assertNotIn('stop', {row['key'] for row in d['summary']['by_check'] if row['fail']})
