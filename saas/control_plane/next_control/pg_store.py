"""Transactional PostgreSQL storage for an isolated NEXT control-plane proof.

No web routes are registered. A future control API must authenticate the owner
and ERP service identities before calling these methods. The store does not
create users, branches, invoices or ERP sites and must never receive their secrets.
"""
from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
import json
import re
from uuid import UUID

from .policy import Capability, Entitlement, _utc


class Rejected(RuntimeError):
    """A deterministic domain rejection; database exceptions are not swallowed."""


@dataclass(frozen=True)
class TenantScope:
    # Construct from a trusted site registry, not an HTTP parameter.
    tenant_id: UUID
    site_key: str


@dataclass(frozen=True)
class PlanRevision:
    revision_id: UUID
    plan_key: str
    revision: int
    capabilities: frozenset[Capability]
    max_users: int | None
    max_branches: int | None
    price_minor: int
    currency: str
    term_months: int

    def __post_init__(self):
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", self.plan_key):
            raise ValueError("invalid plan key")
        if type(self.revision) is not int or self.revision < 1:
            raise ValueError("invalid plan revision")
        if not isinstance(self.capabilities, frozenset) or any(not isinstance(cap, Capability) for cap in self.capabilities):
            raise ValueError("unknown capability")
        for limit in (self.max_users, self.max_branches):
            if limit is not None and (type(limit) is not int or limit < 0):
                raise ValueError("invalid quota")
        if type(self.price_minor) is not int or self.price_minor < 0:
            raise ValueError("invalid integer-minor-unit price")
        if not re.fullmatch(r"[A-Z]{3}", self.currency) or type(self.term_months) is not int or not 1 <= self.term_months <= 120:
            raise ValueError("invalid term/currency")


@dataclass(frozen=True)
class QuotaReservation:
    reservation_id: UUID
    kind: str
    subject_id: UUID
    generation: int
    state: str


def _digest(*values):
    return sha256(json.dumps([str(v) for v in values], separators=(",", ":"), ensure_ascii=True).encode()).hexdigest()


class PgStore:
    def __init__(self, connect):
        # connect() returns a fresh psycopg.Connection in normal transactional mode.
        self._connect = connect

    @staticmethod
    def _lock(c, scope):
        row = c.execute(
            "SELECT security_suspended FROM next_tenant WHERE tenant_id=%s AND site_key=%s FOR UPDATE",
            (scope.tenant_id, scope.site_key),
        ).fetchone()
        if row is None:
            raise Rejected("TENANT_SCOPE_MISMATCH")
        return row[0]

    @staticmethod
    def _current(c, scope, suspended):
        row = c.execute(
            """SELECT e.generation, e.valid_from, e.valid_until, p.capabilities,
                      p.max_users, p.max_branches
                 FROM next_entitlement e JOIN next_plan_revision p USING(revision_id)
                WHERE e.tenant_id=%s""", (scope.tenant_id,)
        ).fetchone()
        if row is None:
            raise Rejected("NO_SUBSCRIPTION")
        generation, start, end, capabilities, users, branches = row
        entitlement = Entitlement(scope.tenant_id, scope.site_key, generation,
                                  frozenset(Capability(x) for x in capabilities), start, end, suspended)
        return entitlement, users, branches

    def create_tenant(self, scope):
        """Owner/provisioning-only registration; does NOT create a site."""
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", scope.site_key):
            raise ValueError("invalid site key")
        with self._connect() as c:
            c.execute("INSERT INTO next_tenant (tenant_id,site_key) VALUES (%s,%s)",
                      (scope.tenant_id, scope.site_key))

    def publish_plan(self, plan: PlanRevision):
        """Publish immutable plan revision; owner authentication is outside this library."""
        with self._connect() as c:
            c.execute("INSERT INTO next_plan(plan_key) VALUES (%s) ON CONFLICT DO NOTHING", (plan.plan_key,))
            c.execute("SELECT plan_key FROM next_plan WHERE plan_key=%s FOR UPDATE", (plan.plan_key,)).fetchone()
            current = c.execute("SELECT coalesce(max(revision),0) FROM next_plan_revision WHERE plan_key=%s",
                                (plan.plan_key,)).fetchone()[0]
            if plan.revision != current + 1:
                raise Rejected("STALE_PLAN_REVISION")
            c.execute("""INSERT INTO next_plan_revision (revision_id,plan_key,revision,capabilities,
                         max_users,max_branches,price_minor,currency,term_months)
                         VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                      (plan.revision_id, plan.plan_key, plan.revision, sorted(x.value for x in plan.capabilities),
                       plan.max_users, plan.max_branches, plan.price_minor, plan.currency, plan.term_months))

    def assign_plan(self, scope, revision_id, valid_until: datetime, expected_generation: int, actor_id, request_id):
        """Immediate plan change or renewal, not a billing charge or scheduled future grant.

        Tenant row lock serializes this with quota reservations. Existing
        reservations and ERP data are not deleted or altered on downgrade.
        """
        until = _utc(valid_until)
        if type(expected_generation) is not int or expected_generation < 0:
            raise ValueError("invalid expected generation")
        digest = _digest(revision_id, until.isoformat(), expected_generation, actor_id)
        with self._connect() as c:
            if self._lock(c, scope):
                raise Rejected("SECURITY_HOLD")
            prior = c.execute(
                "SELECT generation, request_hash FROM next_entitlement_history WHERE tenant_id=%s AND request_id=%s",
                (scope.tenant_id, request_id),
            ).fetchone()
            if prior is not None:
                if prior[1] != digest:
                    raise Rejected("IDEMPOTENCY_CONFLICT")
                # Return the recorded generation, not an assertion it is still current.
                return prior[0]
            now = c.execute("SELECT clock_timestamp()").fetchone()[0]
            if until <= now:
                raise Rejected("INVALID_VALIDITY")
            row = c.execute("SELECT generation FROM next_entitlement WHERE tenant_id=%s",
                            (scope.tenant_id,)).fetchone()
            current = row[0] if row else 0
            if current != expected_generation:
                raise Rejected("STALE_ENTITLEMENT")
            generation = current + 1
            c.execute("""INSERT INTO next_entitlement_history
                         (tenant_id,generation,revision_id,valid_from,valid_until,actor_id,request_id,request_hash)
                         VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
                      (scope.tenant_id, generation, revision_id, now, until, actor_id, request_id, digest))
            if current:
                c.execute("""UPDATE next_entitlement SET generation=%s, revision_id=%s,
                             valid_from=%s, valid_until=%s WHERE tenant_id=%s""",
                          (generation, revision_id, now, until, scope.tenant_id))
            else:
                c.execute("""INSERT INTO next_entitlement (tenant_id,generation,revision_id,valid_from,valid_until)
                             VALUES (%s,%s,%s,%s,%s)""",
                          (scope.tenant_id, generation, revision_id, now, until))
            return generation

    def read_entitlement(self, scope):
        # A consistent read is scoped to the trusted tenant+site and a locked
        # current generation. A caller must not cache it indefinitely.
        with self._connect() as c:
            suspended = self._lock(c, scope)
            return self._current(c, scope, suspended)[0]

    def reserve(self, scope, kind, subject_id, reservation_id, request_id, expected_generation):
        """Reserve an enrollment slot before a trusted native ERP operation.

        Pending slots continue to count until a verified internal result releases
        them; timeouts never automatically free a slot (which could oversell).
        """
        if kind not in ("user", "branch") or type(expected_generation) is not int or expected_generation < 1:
            raise ValueError("invalid quota request")
        with self._connect() as c:
            if self._lock(c, scope):
                raise Rejected("SECURITY_HOLD")
            prior = c.execute(
                """SELECT reservation_id,kind,subject_id,generation,state
                     FROM next_quota_reservation WHERE tenant_id=%s AND request_id=%s""",
                (scope.tenant_id, request_id),
            ).fetchone()
            if prior:
                old = QuotaReservation(*prior)
                if (old.reservation_id, old.kind, old.subject_id, old.generation) != (
                    reservation_id, kind, subject_id, expected_generation
                ):
                    raise Rejected("IDEMPOTENCY_CONFLICT")
                return old
            entitlement, max_users, max_branches = self._current(c, scope, False)
            if entitlement.generation != expected_generation:
                raise Rejected("STALE_ENTITLEMENT")
            now = c.execute("SELECT clock_timestamp()").fetchone()[0]
            if not entitlement.valid_from <= now < entitlement.valid_until:
                raise Rejected("SUBSCRIPTION_INACTIVE")
            if c.execute("""SELECT 1 FROM next_quota_reservation WHERE tenant_id=%s AND kind=%s
                             AND subject_id=%s AND state IN ('pending','active')""",
                         (scope.tenant_id, kind, subject_id)).fetchone():
                raise Rejected("SUBJECT_ALREADY_RESERVED")
            limit = max_users if kind == "user" else max_branches
            usage = c.execute("""SELECT count(*) FROM next_quota_reservation
                                   WHERE tenant_id=%s AND kind=%s AND state IN ('pending','active')""",
                              (scope.tenant_id, kind)).fetchone()[0]
            if limit is not None and usage >= limit:
                raise Rejected("QUOTA_EXHAUSTED")
            c.execute("""INSERT INTO next_quota_reservation
                        (tenant_id,reservation_id,request_id,kind,subject_id,generation,state)
                         VALUES (%s,%s,%s,%s,%s,%s,'pending')""",
                      (scope.tenant_id, reservation_id, request_id, kind, subject_id, expected_generation))
            c.execute("""INSERT INTO next_quota_history (tenant_id,reservation_id,event_id,action,evidence_hash)
                         VALUES (%s,%s,%s,'reserve',%s)""",
                      (scope.tenant_id, reservation_id, request_id,
                       _digest(kind, subject_id, reservation_id, expected_generation)))
            return QuotaReservation(reservation_id, kind, subject_id, expected_generation, "pending")

    def settle_verified(self, scope, reservation_id, subject_id, action, evidence_hash, event_id):
        """Internal adapter only, after verifying native ERP enrollment state.

        This method records a verified outcome; the evidence hash itself is NOT
        authentication. Never expose it to users or release on a mere timeout.
        Does not depend on the subscription still being active.
        """
        if action not in ("confirm", "release") or not re.fullmatch(r"[a-f0-9]{64}", evidence_hash):
            raise ValueError("invalid settlement")
        with self._connect() as c:
            self._lock(c, scope)
            row = c.execute("""SELECT reservation_id,kind,subject_id,generation,state
                                  FROM next_quota_reservation WHERE tenant_id=%s AND reservation_id=%s""",
                            (scope.tenant_id, reservation_id)).fetchone()
            if row is None or row[2] != subject_id:
                raise Rejected("RESERVATION_SCOPE_MISMATCH")
            existing = QuotaReservation(*row)
            prior = c.execute("""SELECT reservation_id, action, evidence_hash FROM next_quota_history
                                 WHERE tenant_id=%s AND event_id=%s""",
                              (scope.tenant_id, event_id)).fetchone()
            if prior:
                if tuple(prior) != (reservation_id, action, evidence_hash):
                    raise Rejected("IDEMPOTENCY_CONFLICT")
                return existing
            if action == "confirm":
                if existing.state != "pending":
                    raise Rejected("INVALID_QUOTA_TRANSITION")
                state = "active"
            else:
                if existing.state not in ("pending", "active"):
                    raise Rejected("INVALID_QUOTA_TRANSITION")
                state = "released"
            c.execute("UPDATE next_quota_reservation SET state=%s WHERE tenant_id=%s AND reservation_id=%s",
                      (state, scope.tenant_id, reservation_id))
            c.execute("""INSERT INTO next_quota_history (tenant_id,reservation_id,event_id,action,evidence_hash)
                         VALUES (%s,%s,%s,%s,%s)""",
                      (scope.tenant_id, reservation_id, event_id, action, evidence_hash))
            return QuotaReservation(existing.reservation_id, existing.kind, existing.subject_id,
                                    existing.generation, state)
