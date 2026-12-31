"""Opt-in real PostgreSQL tests. Never connect to an existing ERP database."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from hashlib import sha256
from pathlib import Path
import os
import re
import unittest
from uuid import uuid4

from next_control.pg_store import PgStore, PlanRevision, Rejected, TenantScope
from next_control.policy import Capability

DSN = os.environ.get("NEXT_CONTROL_TEST_DSN")


@unittest.skipUnless(DSN, "set NEXT_CONTROL_TEST_DSN for a disposable local PostgreSQL database")
class PostgresTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import psycopg
        from psycopg import sql
        from psycopg.conninfo import conninfo_to_dict
        cls.psycopg = psycopg
        cls.sql = sql
        info = conninfo_to_dict(DSN)
        host, name = info.get("host", ""), info.get("dbname", "")
        if not re.fullmatch(r"next_test_[a-z0-9_]{1,40}", name) or not (
            host.startswith("/") or host in ("127.0.0.1", "::1", "localhost")
        ) or info.get("hostaddr"):
            raise RuntimeError("only explicitly named disposable next_test_* local databases")
        # The control schema is never applied to an ERP database or a shared
        # customer database. Every scenario uses a new uniquely named schema.
        with psycopg.connect(DSN) as c:
            if c.execute("SELECT current_database()").fetchone()[0] != name:
                raise RuntimeError("unexpected database")
            if c.execute("""SELECT 1 FROM pg_catalog.pg_tables WHERE schemaname='public'
                            AND (tablename LIKE 'tab%' OR tablename LIKE 'next_%') LIMIT 1""").fetchone():
                raise RuntimeError("database contains ERP or live control tables")
        cls.schema_sql = (Path(__file__).resolve().parents[1] / "schema.sql").read_text()

    def setUp(self):
        self.schema = "next_test_" + uuid4().hex
        with self.psycopg.connect(DSN) as c:
            c.execute(self.sql.SQL("CREATE SCHEMA {}").format(self.sql.Identifier(self.schema)))
            c.execute(self.sql.SQL("SET LOCAL search_path TO {}").format(self.sql.Identifier(self.schema)))
            c.execute(self.schema_sql)
        self.store = PgStore(self.connect)
        self.tenant = TenantScope(uuid4(), "tenant-a")
        self.other = TenantScope(uuid4(), "tenant-b")
        self.store.create_tenant(self.tenant)
        self.store.create_tenant(self.other)
        self.owner = uuid4()
        self.until = datetime.now(timezone.utc) + timedelta(days=365)
        self.plan = PlanRevision(uuid4(), "custom", 1, frozenset({Capability.POS}), 5, 2, 99000, "SAR", 12)
        self.lower = PlanRevision(uuid4(), "custom", 2, frozenset({Capability.SALES}), 1, 1, 49000, "SAR", 12)
        self.store.publish_plan(self.plan)
        self.store.publish_plan(self.lower)

    def connect(self):
        # Identifier generated above contains only ASCII letters/digits/underscore.
        return self.psycopg.connect(DSN, options=f"-c search_path={self.schema}")

    def activate(self, tenant=None, plan=None, expected=0, request=None):
        return self.store.assign_plan(tenant or self.tenant, (plan or self.plan).revision_id,
                                      self.until, expected, self.owner, request or uuid4())

    def reserve(self, tenant=None, kind="user", generation=1, subject=None, rid=None, request=None):
        return self.store.reserve(tenant or self.tenant, kind, subject or uuid4(), rid or uuid4(), request or uuid4(), generation)

    def count(self, tenant, kind=None):
        with self.connect() as c:
            if kind:
                return c.execute("SELECT count(*) FROM next_quota_reservation WHERE tenant_id=%s AND kind=%s AND state IN ('pending','active')",
                                 (tenant.tenant_id, kind)).fetchone()[0]
            return c.execute("SELECT count(*) FROM next_quota_reservation WHERE tenant_id=%s",
                             (tenant.tenant_id,)).fetchone()[0]

    def test_plan_revisions_monotonic_and_immutable(self):
        with self.assertRaisesRegex(Rejected, "STALE_PLAN_REVISION"):
            self.store.publish_plan(PlanRevision(uuid4(), "custom", 4, frozenset({Capability.POS}), 4, 2, 0, "SAR", 12))
        self.store.publish_plan(PlanRevision(uuid4(), "custom", 3, frozenset({Capability.POS, Capability.HR}), 9, 2, 0, "SAR", 12))
        with self.connect() as c:
            self.assertEqual(c.execute("SELECT count(*) FROM next_plan_revision WHERE plan_key='custom'").fetchone()[0], 3)

    def test_plan_assignment_and_history_idempotency(self):
        request = uuid4()
        self.assertEqual(self.activate(request=request), 1)
        self.assertEqual(self.activate(request=request), 1)
        with self.assertRaisesRegex(Rejected, "IDEMPOTENCY_CONFLICT"):
            self.activate(plan=self.lower, request=request)
        with self.assertRaisesRegex(Rejected, "STALE_ENTITLEMENT"):
            self.activate()
        self.assertEqual(self.activate(plan=self.lower, expected=1), 2)
        self.assertEqual(self.store.read_entitlement(self.tenant).generation, 2)
        # Replaying the original event returns its recorded generation, not
        # the current grant or a new history entry.
        self.assertEqual(self.activate(request=request), 1)
        with self.connect() as c:
            self.assertEqual(c.execute("SELECT count(*) FROM next_entitlement_history").fetchone()[0], 2)

    def test_atomic_quota_100_concurrent(self):
        self.activate()
        def attempt(_):
            try:
                self.reserve()
                return "RESERVED"
            except Rejected as exc:
                return str(exc)
        with ThreadPoolExecutor(max_workers=12) as pool:
            outcomes = list(pool.map(attempt, range(100)))
        self.assertEqual(outcomes.count("RESERVED"), 5)
        self.assertEqual(outcomes.count("QUOTA_EXHAUSTED"), 95)
        self.assertEqual(self.count(self.tenant, "user"), 5)
        self.assertEqual(self.count(self.other), 0)
        with self.connect() as c:
            self.assertEqual(c.execute("SELECT count(*) FROM next_quota_history").fetchone()[0], 5)

    def test_concurrent_same_request_does_not_double_allocate(self):
        self.activate()
        subject, rid, request = uuid4(), uuid4(), uuid4()
        with ThreadPoolExecutor(max_workers=10) as pool:
            rows = list(pool.map(lambda _: self.reserve(subject=subject, rid=rid, request=request), range(30)))
        self.assertEqual(len({r.reservation_id for r in rows}), 1)
        self.assertEqual(self.count(self.tenant, "user"), 1)
        with self.assertRaisesRegex(Rejected, "IDEMPOTENCY_CONFLICT"):
            self.reserve(subject=uuid4(), rid=rid, request=request)

    def test_downgrade_preserves_and_blocks_new_slots(self):
        self.activate()
        rows = [self.reserve() for _ in range(3)]
        b = self.reserve(kind="branch")
        self.assertEqual(self.activate(plan=self.lower, expected=1), 2)
        self.assertEqual(self.count(self.tenant, "user"), 3)
        self.assertEqual(self.count(self.tenant, "branch"), 1)
        with self.assertRaisesRegex(Rejected, "STALE_ENTITLEMENT"):
            self.reserve()
        with self.assertRaisesRegex(Rejected, "QUOTA_EXHAUSTED"):
            self.reserve(generation=2)
        with self.assertRaisesRegex(Rejected, "QUOTA_EXHAUSTED"):
            self.reserve(kind="branch", generation=2)
        for r in rows:
            self.store.settle_verified(self.tenant, r.reservation_id, r.subject_id, "release", "a"*64, uuid4())
        self.assertEqual(self.count(self.tenant, "user"), 0)
        self.reserve(generation=2)
        self.assertEqual(self.count(self.tenant, "user"), 1)
        self.assertEqual(self.count(self.tenant, "branch"), 1)
        self.assertEqual(self.count(self.tenant), 5)  # historical rows retained

    def test_tenant_isolation_and_request_reuse(self):
        self.activate()
        self.activate(tenant=self.other)
        subject, rid, request = uuid4(), uuid4(), uuid4()
        a = self.reserve(subject=subject, rid=rid, request=request)
        b = self.reserve(tenant=self.other, subject=subject, rid=rid, request=request)
        self.assertEqual(a.reservation_id, b.reservation_id)
        self.assertEqual(self.count(self.tenant), 1)
        self.assertEqual(self.count(self.other), 1)
        invalid = TenantScope(self.tenant.tenant_id, self.other.site_key)
        with self.assertRaisesRegex(Rejected, "TENANT_SCOPE_MISMATCH"):
            self.store.read_entitlement(invalid)
        with self.assertRaisesRegex(Rejected, "TENANT_SCOPE_MISMATCH"):
            self.reserve(tenant=invalid)
        different = self.reserve()
        with self.assertRaisesRegex(Rejected, "RESERVATION_SCOPE_MISMATCH"):
            self.store.settle_verified(self.other, different.reservation_id, different.subject_id,
                                       "release", "b"*64, uuid4())

    def test_settlement_idempotent_and_no_unverified_release(self):
        self.activate()
        r = self.reserve()
        evt = uuid4()
        active = self.store.settle_verified(self.tenant, r.reservation_id, r.subject_id,
                                            "confirm", "c"*64, evt)
        self.assertEqual(active.state, "active")
        self.assertEqual(self.store.settle_verified(self.tenant, r.reservation_id, r.subject_id,
                                                    "confirm", "c"*64, evt).state, "active")
        with self.assertRaisesRegex(Rejected, "IDEMPOTENCY_CONFLICT"):
            self.store.settle_verified(self.tenant, r.reservation_id, r.subject_id, "release", "c"*64, evt)
        with self.assertRaisesRegex(Rejected, "RESERVATION_SCOPE_MISMATCH"):
            self.store.settle_verified(self.tenant, r.reservation_id, uuid4(), "release", "c"*64, uuid4())
        self.assertEqual(self.count(self.tenant, "user"), 1)
        rel = self.store.settle_verified(self.tenant, r.reservation_id, r.subject_id, "release", "d"*64, uuid4())
        self.assertEqual(rel.state, "released")
        self.assertEqual(self.count(self.tenant, "user"), 0)
        self.assertEqual(self.count(self.tenant), 1)

    def test_spot_atomic_generation_and_plan_downgrade(self):
        self.activate()
        def upgrade(_):
            try:
                return self.activate(plan=self.lower, expected=1)
            except Rejected as exc:
                return str(exc)
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(upgrade, range(20)))
        self.assertEqual(results.count(2), 1)
        self.assertEqual(results.count("STALE_ENTITLEMENT"), 19)

    def test_database_immutability_and_pointer_guard(self):
        self.activate()
        r = self.reserve()
        bad_sql = [
            ("UPDATE next_plan_revision SET price_minor=1 WHERE revision_id=%s", (self.plan.revision_id,)),
            ("DELETE FROM next_entitlement_history WHERE tenant_id=%s", (self.tenant.tenant_id,)),
            ("UPDATE next_entitlement SET generation=3 WHERE tenant_id=%s", (self.tenant.tenant_id,)),
            ("UPDATE next_entitlement SET generation=2 WHERE tenant_id=%s", (self.tenant.tenant_id,)),
            ("DELETE FROM next_entitlement WHERE tenant_id=%s", (self.tenant.tenant_id,)),
            ("UPDATE next_tenant SET site_key='bad' WHERE tenant_id=%s", (self.tenant.tenant_id,)),
            ("DELETE FROM next_quota_reservation WHERE reservation_id=%s", (r.reservation_id,)),
            ("UPDATE next_quota_reservation SET subject_id=%s WHERE reservation_id=%s", (uuid4(),r.reservation_id)),
            ("DELETE FROM next_quota_history WHERE reservation_id=%s", (r.reservation_id,)),
        ]
        for query, params in bad_sql:
            with self.subTest(query=query), self.assertRaises(self.psycopg.errors.RaiseException):
                with self.connect() as c:
                    c.execute(query, params)
        self.assertEqual(self.store.read_entitlement(self.tenant).generation, 1)
        self.assertEqual(self.count(self.tenant), 1)

    def test_expired_subscription_refuses_new_quota_preserves_history(self):
        now = datetime.now(timezone.utc)
        start, end = now - timedelta(days=2), now - timedelta(days=1)
        # Seed an expired synthetic grant with its immutable matching history.
        with self.connect() as c:
            c.execute("""INSERT INTO next_entitlement_history
                         (tenant_id,generation,revision_id,valid_from,valid_until,actor_id,request_id,request_hash)
                         VALUES (%s,1,%s,%s,%s,%s,%s,%s)""",
                      (self.tenant.tenant_id,self.plan.revision_id,start,end,self.owner,uuid4(),"a"*64))
            c.execute("INSERT INTO next_entitlement VALUES (%s,1,%s,%s,%s)",
                      (self.tenant.tenant_id,self.plan.revision_id,start,end))
        with self.assertRaisesRegex(Rejected, "SUBSCRIPTION_INACTIVE"):
            self.reserve()
        self.assertEqual(self.store.read_entitlement(self.tenant).generation, 1)
        self.assertEqual(self.count(self.tenant), 0)

    def test_security_suspend_blocks_new_quota(self):
        self.activate()
        r = self.reserve()
        with self.connect() as c:
            c.execute("UPDATE next_tenant SET security_suspended=true WHERE tenant_id=%s", (self.tenant.tenant_id,))
        with self.assertRaisesRegex(Rejected, "SECURITY_HOLD"):
            self.reserve()
        self.assertTrue(self.store.read_entitlement(self.tenant).security_suspended)
        # A trusted verified resolution can still settle an existing reservation.
        self.assertEqual(self.store.settle_verified(self.tenant, r.reservation_id, r.subject_id,
                                                    "release", "e"*64, uuid4()).state, "released")


if __name__ == "__main__":
    unittest.main()
