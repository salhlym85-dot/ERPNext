-- Initial standalone PostgreSQL control-plane schema. Apply to a NEW separate
-- control database only, never to an ERPNext tenant database.
CREATE TABLE next_tenant (
    tenant_id uuid PRIMARY KEY,
    site_key text NOT NULL UNIQUE CHECK (site_key ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
    security_suspended boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE next_plan (
    plan_key text PRIMARY KEY CHECK (plan_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE next_plan_revision (
    revision_id uuid PRIMARY KEY,
    plan_key text NOT NULL REFERENCES next_plan(plan_key),
    revision integer NOT NULL CHECK (revision > 0),
    capabilities text[] NOT NULL CHECK (
        array_position(capabilities, NULL) IS NULL AND
        capabilities <@ ARRAY['sales','purchase','accounting','stock','pos','hr','projects','rental',
        'manufacturing','property','ecommerce','service','expenses']::text[]
    ),
    max_users integer CHECK (max_users IS NULL OR max_users >= 0),
    max_branches integer CHECK (max_branches IS NULL OR max_branches >= 0),
    price_minor bigint NOT NULL CHECK (price_minor >= 0),
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    term_months integer NOT NULL CHECK (term_months BETWEEN 1 AND 120),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (plan_key, revision)
);
CREATE TABLE next_entitlement (
    tenant_id uuid PRIMARY KEY REFERENCES next_tenant(tenant_id),
    generation bigint NOT NULL CHECK (generation > 0),
    revision_id uuid NOT NULL REFERENCES next_plan_revision(revision_id),
    valid_from timestamptz NOT NULL,
    valid_until timestamptz NOT NULL CHECK (valid_until > valid_from)
);
CREATE TABLE next_entitlement_history (
    tenant_id uuid NOT NULL REFERENCES next_tenant(tenant_id),
    generation bigint NOT NULL CHECK (generation > 0),
    revision_id uuid NOT NULL REFERENCES next_plan_revision(revision_id),
    valid_from timestamptz NOT NULL,
    valid_until timestamptz NOT NULL CHECK (valid_until > valid_from),
    actor_id uuid NOT NULL,
    request_id uuid NOT NULL,
    request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (tenant_id, generation),
    UNIQUE (tenant_id, request_id)
);
CREATE TABLE next_quota_reservation (
    tenant_id uuid NOT NULL REFERENCES next_tenant(tenant_id),
    reservation_id uuid NOT NULL,
    request_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('user','branch')),
    subject_id uuid NOT NULL,
    generation bigint NOT NULL CHECK (generation > 0),
    state text NOT NULL CHECK (state IN ('pending','active','released')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (tenant_id, reservation_id),
    FOREIGN KEY (tenant_id,generation) REFERENCES next_entitlement_history(tenant_id,generation),
    UNIQUE (tenant_id, request_id)
);
CREATE UNIQUE INDEX next_quota_subject_live_unique
ON next_quota_reservation (tenant_id,kind,subject_id) WHERE state IN ('pending','active');
CREATE INDEX next_quota_count ON next_quota_reservation(tenant_id,kind,state);
CREATE TABLE next_quota_history (
    tenant_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    event_id uuid NOT NULL,
    action text NOT NULL CHECK (action IN ('reserve','confirm','release')),
    evidence_hash text NOT NULL CHECK (evidence_hash ~ '^[a-f0-9]{64}$'),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (tenant_id, event_id),
    FOREIGN KEY (tenant_id,reservation_id) REFERENCES next_quota_reservation(tenant_id,reservation_id)
);
CREATE FUNCTION next_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'immutable control-plane record';
END;
$$;
CREATE TRIGGER next_plan_immutable BEFORE UPDATE OR DELETE ON next_plan
FOR EACH ROW EXECUTE FUNCTION next_immutable();
CREATE TRIGGER next_plan_revision_immutable BEFORE UPDATE OR DELETE ON next_plan_revision
FOR EACH ROW EXECUTE FUNCTION next_immutable();
CREATE TRIGGER next_entitlement_history_immutable BEFORE UPDATE OR DELETE ON next_entitlement_history
FOR EACH ROW EXECUTE FUNCTION next_immutable();
CREATE TRIGGER next_quota_history_immutable BEFORE UPDATE OR DELETE ON next_quota_history
FOR EACH ROW EXECUTE FUNCTION next_immutable();
CREATE FUNCTION next_quota_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.tenant_id <> NEW.tenant_id OR OLD.reservation_id <> NEW.reservation_id
        OR OLD.request_id <> NEW.request_id OR OLD.kind <> NEW.kind
        OR OLD.subject_id <> NEW.subject_id OR OLD.generation <> NEW.generation OR OLD.created_at <> NEW.created_at THEN
        RAISE EXCEPTION 'quota identity immutable';
    END IF;
    IF NOT ((OLD.state = 'pending' AND NEW.state IN ('active','released'))
        OR (OLD.state = 'active' AND NEW.state = 'released')) THEN
        RAISE EXCEPTION 'invalid quota transition';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER next_quota_state_guard BEFORE UPDATE ON next_quota_reservation
FOR EACH ROW EXECUTE FUNCTION next_quota_transition();
CREATE TRIGGER next_quota_no_delete BEFORE DELETE ON next_quota_reservation
FOR EACH ROW EXECUTE FUNCTION next_immutable();
CREATE FUNCTION next_entitlement_pointer_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.tenant_id <> NEW.tenant_id OR NEW.generation <> OLD.generation + 1 THEN
            RAISE EXCEPTION 'stale or changed entitlement identity';
        END IF;
    ELSIF NEW.generation <> 1 THEN
        RAISE EXCEPTION 'initial entitlement generation must be one';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM next_entitlement_history h
        WHERE h.tenant_id = NEW.tenant_id AND h.generation = NEW.generation
            AND h.revision_id = NEW.revision_id AND h.valid_from = NEW.valid_from
            AND h.valid_until = NEW.valid_until
    ) THEN
        RAISE EXCEPTION 'entitlement history mismatch';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER next_entitlement_guard BEFORE INSERT OR UPDATE ON next_entitlement
FOR EACH ROW EXECUTE FUNCTION next_entitlement_pointer_guard();
CREATE TRIGGER next_entitlement_no_delete BEFORE DELETE ON next_entitlement
FOR EACH ROW EXECUTE FUNCTION next_immutable();
CREATE FUNCTION next_tenant_identity_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.tenant_id <> NEW.tenant_id OR OLD.site_key <> NEW.site_key OR OLD.created_at <> NEW.created_at THEN
        RAISE EXCEPTION 'tenant identity is immutable';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER next_tenant_identity BEFORE UPDATE ON next_tenant
FOR EACH ROW EXECUTE FUNCTION next_tenant_identity_guard();
CREATE TRIGGER next_tenant_no_delete BEFORE DELETE ON next_tenant
FOR EACH ROW EXECUTE FUNCTION next_immutable();

CREATE FUNCTION next_quota_initial() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.state <> 'pending' THEN
        RAISE EXCEPTION 'reservation must start pending';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER next_quota_initial_guard BEFORE INSERT ON next_quota_reservation
FOR EACH ROW EXECUTE FUNCTION next_quota_initial();
