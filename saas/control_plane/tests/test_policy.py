import unittest
from dataclasses import replace
from datetime import datetime, timezone, timedelta
from uuid import uuid4

from next_control.policy import (
    AcceptedEvent, Actor, Capability, Entitlement, EventKind, Target, WorkerContext,
    authorize_engine, authorize_user,
)
from next_control.pg_store import PlanRevision


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 31, tzinfo=timezone.utc)
        self.tenant = uuid4()
        self.branch = uuid4()
        self.actor = Actor(self.tenant, "tenant-a", uuid4(), frozenset({self.branch}),
                           frozenset({"pos.create", "accounting.view", "records.historical.read",
                                      "records.historical.export"}))
        self.target = Target(self.tenant, "tenant-a", self.branch)
        self.plan = Entitlement(self.tenant, "tenant-a", 1, frozenset({Capability.POS}),
                                self.now - timedelta(days=1), self.now + timedelta(days=365))

    def check(self, action, reason, allowed=False, *, actor=None, target=None, entitlement=None, now=None):
        result = authorize_user(actor or self.actor, target or self.target, entitlement or self.plan, action, now or self.now)
        self.assertEqual((result.allowed, result.reason), (allowed, reason))

    def test_pos_only(self):
        self.check("pos.create", "PLAN_AND_NATIVE_PERMISSION", True)
        self.check("accounting.view", "FEATURE_NOT_GRANTED")
        self.check("stock.create", "NATIVE_PERMISSION_REQUIRED")

    def test_discount_and_cost_visibility_require_separate_permission(self):
        self.check("pos.discount", "NATIVE_PERMISSION_REQUIRED")
        granted = replace(self.actor, native_permissions=self.actor.native_permissions | {"pos.discount"})
        self.check("pos.discount", "PLAN_AND_NATIVE_PERMISSION", True, actor=granted)
        self.check("accounting.profit.view", "NATIVE_PERMISSION_REQUIRED")

    def test_role_cannot_be_granted_by_plan(self):
        self.check("pos.delete", "NATIVE_PERMISSION_REQUIRED")
        self.check("accounting.create", "NATIVE_PERMISSION_REQUIRED",
                   entitlement=replace(self.plan, capabilities=frozenset({Capability.ACCOUNTING})))

    def test_cross_tenant_target(self):
        self.check("pos.create", "TENANT_SCOPE_MISMATCH", target=replace(self.target, tenant_id=uuid4()))

    def test_cross_tenant_actor(self):
        self.check("pos.create", "TENANT_SCOPE_MISMATCH", actor=replace(self.actor, tenant_id=uuid4()))

    def test_cross_tenant_entitlement(self):
        self.check("pos.create", "TENANT_SCOPE_MISMATCH", entitlement=replace(self.plan, tenant_id=uuid4()))

    def test_site_identity_mismatch(self):
        self.check("pos.create", "TENANT_SCOPE_MISMATCH", target=replace(self.target, site_key="tenant-b"))
        self.check("pos.create", "TENANT_SCOPE_MISMATCH", actor=replace(self.actor, site_key="tenant-b"))

    def test_branch_scope(self):
        self.check("pos.create", "BRANCH_SCOPE_MISMATCH", target=replace(self.target, branch_id=uuid4()))

    def test_expiry_exact_boundary(self):
        self.check("pos.create", "SUBSCRIPTION_INACTIVE", now=self.plan.valid_until)
        self.check("pos.create", "PLAN_AND_NATIVE_PERMISSION", True, now=self.plan.valid_until - timedelta(microseconds=1))

    def test_future_subscription(self):
        self.check("pos.create", "SUBSCRIPTION_INACTIVE", now=self.plan.valid_from - timedelta(microseconds=1))

    def test_downgrade_restores_no_permissions(self):
        lower = replace(self.plan, generation=2, capabilities=frozenset())
        self.check("pos.create", "FEATURE_NOT_GRANTED", entitlement=lower)
        issued = replace(self.target, historical_issued_document=True)
        self.check("records.historical.read", "HISTORICAL_READ_ONLY", True, entitlement=lower, target=issued)

    def test_historical_read_and_export_after_expiry(self):
        issued = replace(self.target, historical_issued_document=True)
        for action in ("records.historical.read", "records.historical.export"):
            self.check(action, "HISTORICAL_READ_ONLY", True, target=issued, now=self.plan.valid_until)
            self.check(action, "NOT_AN_ISSUED_HISTORICAL_RECORD", now=self.plan.valid_until)
        self.check("records.historical.read", "BRANCH_SCOPE_MISMATCH",
                   target=replace(issued, branch_id=uuid4()), now=self.plan.valid_until)

    def test_history_requires_native_permission(self):
        issued = replace(self.target, historical_issued_document=True)
        actor = replace(self.actor, native_permissions=frozenset({"pos.create"}))
        self.check("records.historical.export", "NATIVE_PERMISSION_REQUIRED", actor=actor, target=issued)

    def test_security_hold_denies_all_user_access(self):
        suspended = replace(self.plan, security_suspended=True)
        self.check("pos.create", "SECURITY_HOLD", entitlement=suspended)
        self.check("records.historical.read", "SECURITY_HOLD", entitlement=suspended,
                   target=replace(self.target, historical_issued_document=True))

    def test_disabled_user(self):
        self.check("pos.create", "SECURITY_HOLD", actor=replace(self.actor, enabled=False))

    def test_unknown_and_internal_actions_not_public(self):
        for stage in ("ledger.post", "stock.consume", "vat.record", "fiscal.process",
                      "fiscal.retry", "payment.allocate", "unknown.action"):
            self.check(stage, "UNKNOWN_OR_INTERNAL_ACTION",
                       actor=replace(self.actor, native_permissions=self.actor.native_permissions | {stage}))

    def test_datetime_and_plan_type_checked(self):
        with self.assertRaises(ValueError):
            replace(self.plan, valid_from=datetime(2026, 12, 31))
        with self.assertRaises(ValueError):
            replace(self.plan, generation=0)
        with self.assertRaises(ValueError):
            replace(self.plan, capabilities=frozenset({"pos"}))
        with self.assertRaises(ValueError):
            authorize_user(self.actor, self.target, self.plan, "pos.create", datetime(2026, 12, 31))

    def test_worker_pos_engine_is_not_plan_gated(self):
        event = AcceptedEvent(uuid4(), self.tenant, "tenant-a", EventKind.POS_SALE, True)
        stages = frozenset({"ledger.post", "stock.consume", "vat.record", "payment.allocate",
                            "customer.balance", "fiscal.process"})
        worker = WorkerContext(self.tenant, "tenant-a", event.event_id, stages)
        for stage in stages:
            self.assertTrue(authorize_engine(worker, event, stage).allowed)
        # An advanced worker cannot fabricate an unsupported operation.
        self.assertFalse(authorize_engine(replace(worker, allowed_stages=stages | {"ledger.reverse"}),
                                          event, "ledger.reverse").allowed)

    def test_worker_not_accepted_and_wrong_scope(self):
        event = AcceptedEvent(uuid4(), self.tenant, "tenant-a", EventKind.SALES_INVOICE, True)
        worker = WorkerContext(self.tenant, "tenant-a", event.event_id, frozenset({"ledger.post"}))
        self.assertFalse(authorize_engine(worker, replace(event, durably_accepted=False), "ledger.post").allowed)
        self.assertFalse(authorize_engine(replace(worker, tenant_id=uuid4()), event, "ledger.post").allowed)
        self.assertFalse(authorize_engine(replace(worker, site_key="tenant-b"), event, "ledger.post").allowed)
        self.assertFalse(authorize_engine(replace(worker, event_id=uuid4()), event, "ledger.post").allowed)
        self.assertFalse(authorize_engine(worker, event, "fiscal.process").allowed)

    def test_fiscal_recovery_worker_cannot_create_invoice(self):
        event = AcceptedEvent(uuid4(), self.tenant, "tenant-a", EventKind.FISCAL_RECOVERY, True)
        worker = WorkerContext(self.tenant, "tenant-a", event.event_id,
                               frozenset({"fiscal.reconcile", "fiscal.retry", "ledger.post"}))
        self.assertTrue(authorize_engine(worker, event, "fiscal.reconcile").allowed)
        self.assertFalse(authorize_engine(worker, event, "ledger.post").allowed)

    def test_plan_arbitrary_mix_and_minor_unit_money(self):
        plan = PlanRevision(uuid4(), "custom", 1, frozenset({Capability.HR, Capability.POS}),
                            None, 0, 109999, "SAR", 12)
        self.assertEqual(plan.price_minor, 109999)
        for changes in ({"price_minor": 1.5}, {"max_users": True}, {"max_branches": -1},
                        {"capabilities": frozenset({"ledger.post"})}, {"revision": 0},
                        {"term_months": 0}, {"currency": "sar"}, {"plan_key": "A/B"}):
            with self.assertRaises(ValueError):
                replace(plan, **changes)


if __name__ == "__main__":
    unittest.main()
