"""NEXT entitlement policy. This module does not authenticate callers.

Only a trusted ERP adapter may construct actor/object contexts after the native
session, site, company, branch and document permissions have been checked.
No HTTP endpoint or financial posting path is supplied by this proof.
"""
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from types import MappingProxyType
from uuid import UUID


class Capability(str, Enum):
    SALES = "sales"
    PURCHASE = "purchase"
    ACCOUNTING = "accounting"
    STOCK = "stock"
    POS = "pos"
    HR = "hr"
    PROJECTS = "projects"
    RENTAL = "rental"
    MANUFACTURING = "manufacturing"
    PROPERTY = "property"
    ECOMMERCE = "ecommerce"
    SERVICE = "service"
    EXPENSES = "expenses"


@dataclass(frozen=True)
class ActionRule:
    feature: Capability | None
    native_permission: str
    historical_only: bool = False


def _actions():
    rules = {}
    for feature in Capability:
        for operation in ("view", "create", "update", "delete", "approve", "print", "export"):
            name = f"{feature.value}.{operation}"
            rules[name] = ActionRule(feature, name)
    for feature, special in (
        (Capability.SALES, "discount"), (Capability.POS, "discount"),
        (Capability.PURCHASE, "cost.view"), (Capability.STOCK, "cost.view"),
        (Capability.ACCOUNTING, "profit.view"), (Capability.SALES, "profit.view"),
    ):
        name = f"{feature.value}.{special}"
        rules[name] = ActionRule(feature, name)
    # Separate explicit historical permission: this is never a blanket read bypass.
    rules["records.historical.read"] = ActionRule(None, "records.historical.read", True)
    rules["records.historical.export"] = ActionRule(None, "records.historical.export", True)
    return MappingProxyType(rules)


ACTIONS = _actions()


@dataclass(frozen=True)
class Entitlement:
    tenant_id: UUID
    site_key: str
    generation: int
    capabilities: frozenset[Capability]
    valid_from: datetime
    valid_until: datetime
    security_suspended: bool = False

    def __post_init__(self):
        if type(self.generation) is not int or self.generation < 1 or not isinstance(self.capabilities, frozenset) or any(not isinstance(x, Capability) for x in self.capabilities):
            raise ValueError("invalid entitlement")
        if not self.site_key or not _utc(self.valid_from) < _utc(self.valid_until):
            raise ValueError("invalid scope or validity")


@dataclass(frozen=True)
class Actor:
    tenant_id: UUID
    site_key: str
    user_id: UUID
    branch_ids: frozenset[UUID]
    native_permissions: frozenset[str]
    enabled: bool = True


@dataclass(frozen=True)
class Target:
    tenant_id: UUID
    site_key: str
    branch_id: UUID
    # Determined by the native server from persisted fiscal/business state.
    historical_issued_document: bool = False


@dataclass(frozen=True)
class Decision:
    allowed: bool
    reason: str


def _utc(value):
    if not isinstance(value, datetime) or value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("timezone-aware timestamp required")
    return value.astimezone(timezone.utc)


def authorize_user(actor: Actor, target: Target, entitlement: Entitlement, action: str, now: datetime) -> Decision:
    """Fail closed independently of what the UI shows or what the plan contains."""
    rule = ACTIONS.get(action)
    if rule is None:
        return Decision(False, "UNKNOWN_OR_INTERNAL_ACTION")
    if not actor.enabled or entitlement.security_suspended:
        return Decision(False, "SECURITY_HOLD")
    if not (
        actor.tenant_id == target.tenant_id == entitlement.tenant_id
        and actor.site_key == target.site_key == entitlement.site_key
    ):
        return Decision(False, "TENANT_SCOPE_MISMATCH")
    if target.branch_id not in actor.branch_ids:
        return Decision(False, "BRANCH_SCOPE_MISMATCH")
    if rule.native_permission not in actor.native_permissions:
        return Decision(False, "NATIVE_PERMISSION_REQUIRED")
    at = _utc(now)
    if rule.historical_only:
        return (
            Decision(True, "HISTORICAL_READ_ONLY")
            if target.historical_issued_document
            else Decision(False, "NOT_AN_ISSUED_HISTORICAL_RECORD")
        )
    if not _utc(entitlement.valid_from) <= at < _utc(entitlement.valid_until):
        return Decision(False, "SUBSCRIPTION_INACTIVE")
    if rule.feature not in entitlement.capabilities:
        return Decision(False, "FEATURE_NOT_GRANTED")
    return Decision(True, "PLAN_AND_NATIVE_PERMISSION")


class EventKind(str, Enum):
    POS_SALE = "pos_sale"
    SALES_INVOICE = "sales_invoice"
    PURCHASE_RECEIPT = "purchase_receipt"
    CREDIT_NOTE = "credit_note"
    FISCAL_RECOVERY = "fiscal_recovery"


# Internal stages are not public user actions, nor configurable plan features.
# An adapter must load an existing accepted event and issue the worker context
# only from an authenticated internal queue. This is not a signing protocol.
_ENGINE_STAGES = MappingProxyType({
    EventKind.POS_SALE: frozenset({"ledger.post", "stock.consume", "vat.record", "payment.allocate", "fiscal.process", "customer.balance"}),
    EventKind.SALES_INVOICE: frozenset({"ledger.post", "stock.consume", "vat.record", "customer.balance", "fiscal.process"}),
    EventKind.PURCHASE_RECEIPT: frozenset({"ledger.post", "stock.receive", "vat.record", "supplier.balance"}),
    EventKind.CREDIT_NOTE: frozenset({"ledger.reverse", "vat.adjust", "customer.balance", "fiscal.process", "refund.allocate"}),
    EventKind.FISCAL_RECOVERY: frozenset({"fiscal.reconcile", "fiscal.retry", "artifact.recover"}),
})


@dataclass(frozen=True)
class WorkerContext:
    tenant_id: UUID
    site_key: str
    event_id: UUID
    allowed_stages: frozenset[str]


@dataclass(frozen=True)
class AcceptedEvent:
    event_id: UUID
    tenant_id: UUID
    site_key: str
    kind: EventKind
    durably_accepted: bool


def authorize_engine(worker: WorkerContext, event: AcceptedEvent, stage: str) -> Decision:
    """No plan tier check: complete accepted business/fiscal obligations safely.

    The actual accounting, stock and fiscal engines remain authoritative for
    amounts, idempotency, immutability and legally allowed transmission.
    """
    if not event.durably_accepted:
        return Decision(False, "EVENT_NOT_ACCEPTED")
    if (worker.tenant_id, worker.site_key, worker.event_id) != (event.tenant_id, event.site_key, event.event_id):
        return Decision(False, "WORKER_SCOPE_MISMATCH")
    if stage not in worker.allowed_stages or stage not in _ENGINE_STAGES.get(event.kind, frozenset()):
        return Decision(False, "STAGE_NOT_GRANTED")
    return Decision(True, "ACCEPTED_OBLIGATION")
