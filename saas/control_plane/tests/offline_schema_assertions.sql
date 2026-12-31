-- Real PostgreSQL single-user schema checks. Synthetic fixed UUIDs only.
-- Must be run after schema.sql in a newly created separate schema/database.
INSERT INTO next_tenant(tenant_id,site_key) VALUES
 ('11111111-1111-4111-8111-111111111111','tenant-a'),
 ('22222222-2222-4222-8222-222222222222','tenant-b');
INSERT INTO next_plan(plan_key) VALUES ('custom-plan'), ('bad');
INSERT INTO next_plan_revision(revision_id,plan_key,revision,capabilities,max_users,max_branches,price_minor,currency,term_months)
 VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','custom-plan',1,ARRAY['pos'],5,2,99000,'SAR',12),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','custom-plan',2,ARRAY['sales'],1,1,49000,'SAR',12);
DO $assert$
DECLARE denied bool; a uuid := '11111111-1111-4111-8111-111111111111';
 b uuid := '22222222-2222-4222-8222-222222222222';
 p1 uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; p2 uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 owner_id uuid := '33333333-3333-4333-8333-333333333333';
 req1 uuid := '44444444-4444-4444-8444-444444444444';
 req2 uuid := '55555555-5555-4555-8555-555555555555';
 slot uuid := '66666666-6666-4666-8666-666666666666';
 subject uuid := '77777777-7777-4777-8777-777777777777';
 start_at timestamptz := '2026-12-31T00:00:00Z'; end_at timestamptz := '2027-12-31T00:00:00Z';
BEGIN
 -- 1) pointer cannot exist without immutable matching history.
 denied := false;
 BEGIN INSERT INTO next_entitlement VALUES(a,1,p1,start_at,end_at);
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 1 failed'; END IF;
 INSERT INTO next_entitlement_history(tenant_id,generation,revision_id,valid_from,valid_until,actor_id,request_id,request_hash)
 VALUES(a,1,p1,start_at,end_at,owner_id,req1,repeat('a',64));
 INSERT INTO next_entitlement VALUES(a,1,p1,start_at,end_at);
 -- 2) naked generation advance.
 denied := false;
 BEGIN UPDATE next_entitlement SET generation=2 WHERE tenant_id=a;
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 2 failed'; END IF;
 -- 3) plan immutability.
 denied := false; BEGIN UPDATE next_plan_revision SET price_minor=1 WHERE revision_id=p1;
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 3 failed'; END IF;
 -- 4) reject internal engine as plan capability.
 denied := false;
 BEGIN INSERT INTO next_plan_revision VALUES(gen_random_uuid(),'bad',1,ARRAY['ledger.post'],1,1,1,'SAR',12,clock_timestamp());
 EXCEPTION WHEN check_violation THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 4 failed'; END IF;
 -- 5) reserve once; duplicate active/pending subject denied.
 INSERT INTO next_quota_reservation(tenant_id,reservation_id,request_id,kind,subject_id,generation,state)
 VALUES(a,slot,req1,'user',subject,1,'pending');
 denied := false;
 BEGIN INSERT INTO next_quota_reservation(tenant_id,reservation_id,request_id,kind,subject_id,generation,state)
 VALUES(a,gen_random_uuid(),gen_random_uuid(),'user',subject,1,'pending');
 EXCEPTION WHEN unique_violation THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 5 failed'; END IF;
 -- 6) same IDs under the other tenant are separate, not a collision.
 INSERT INTO next_entitlement_history(tenant_id,generation,revision_id,valid_from,valid_until,actor_id,request_id,request_hash)
 VALUES(b,1,p1,start_at,end_at,owner_id,req1,repeat('a',64));
 INSERT INTO next_entitlement VALUES(b,1,p1,start_at,end_at);
 INSERT INTO next_quota_reservation(tenant_id,reservation_id,request_id,kind,subject_id,generation,state)
 VALUES(b,slot,req1,'user',subject,1,'pending');
 IF (SELECT count(*) FROM next_quota_reservation WHERE tenant_id=a)<>1
    OR (SELECT count(*) FROM next_quota_reservation WHERE tenant_id=b)<>1 THEN
    RAISE EXCEPTION 'assert 6 failed'; END IF;
 -- 7) downgrade advances the pointer without deleting existing slots.
 INSERT INTO next_entitlement_history(tenant_id,generation,revision_id,valid_from,valid_until,actor_id,request_id,request_hash)
 VALUES(a,2,p2,start_at,end_at,owner_id,req2,repeat('b',64));
 UPDATE next_entitlement SET generation=2,revision_id=p2 WHERE tenant_id=a;
 IF (SELECT generation FROM next_entitlement WHERE tenant_id=a)<>2
    OR (SELECT count(*) FROM next_quota_reservation WHERE tenant_id=a)<>1 THEN
    RAISE EXCEPTION 'assert 7 failed'; END IF;
 -- 8) append-only fiscal-independent history and tenant identity.
 denied := false; BEGIN DELETE FROM next_entitlement_history WHERE tenant_id=a;
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 8 failed'; END IF;
 denied := false; BEGIN UPDATE next_tenant SET site_key='different' WHERE tenant_id=a;
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 9 failed'; END IF;
 -- 10) pending -> active -> released; terminal identity retained.
 UPDATE next_quota_reservation SET state='active' WHERE tenant_id=a AND reservation_id=slot;
 UPDATE next_quota_reservation SET state='released' WHERE tenant_id=a AND reservation_id=slot;
 denied := false; BEGIN UPDATE next_quota_reservation SET state='active' WHERE tenant_id=a AND reservation_id=slot;
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 10 failed'; END IF;
 -- 11) refuse deleting reservation history.
 INSERT INTO next_quota_history(tenant_id,reservation_id,event_id,action,evidence_hash)
 VALUES(a,slot,req1,'reserve',repeat('c',64));
 denied := false; BEGIN DELETE FROM next_quota_history WHERE tenant_id=a;
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 11 failed'; END IF;
 -- 12) pointer cannot roll back to prior plan even though old history exists.
 denied := false; BEGIN UPDATE next_entitlement SET generation=1,revision_id=p1 WHERE tenant_id=a;
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 12 failed'; END IF;
 -- 13) a new quota reservation cannot be inserted as active.
 denied := false;
 BEGIN INSERT INTO next_quota_reservation(tenant_id,reservation_id,request_id,kind,subject_id,generation,state)
 VALUES(a,gen_random_uuid(),gen_random_uuid(),'user',gen_random_uuid(),2,'active');
 EXCEPTION WHEN raise_exception THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 13 failed'; END IF;
 -- 14) quota generation must refer to an existing grant in that tenant.
 denied := false;
 BEGIN INSERT INTO next_quota_reservation(tenant_id,reservation_id,request_id,kind,subject_id,generation,state)
 VALUES(b,gen_random_uuid(),gen_random_uuid(),'user',gen_random_uuid(),2,'pending');
 EXCEPTION WHEN foreign_key_violation THEN denied := true; END;
 IF NOT denied THEN RAISE EXCEPTION 'assert 14 failed'; END IF;
 RAISE NOTICE 'NEXT_SCHEMA_ASSERTIONS_PASS:14';
END
$assert$;
