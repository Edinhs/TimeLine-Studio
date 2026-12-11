-- Transaction ownership and migration bookkeeping live in server/store.ts.
CREATE TABLE argus.write_guard (id INTEGER PRIMARY KEY CHECK (id = 1));
INSERT INTO argus.write_guard (id) VALUES (1);

CREATE TABLE argus.user_account (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);

CREATE TABLE argus.program (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  name TEXT GENERATED ALWAYS AS ((payload ->> 'name')) STORED,
  classification TEXT GENERATED ALWAYS AS (CASE WHEN payload ->> 'classification' IN ('C1', 'C2', 'C3', 'C4') THEN payload ->> 'classification' END) STORED,
  status TEXT GENERATED ALWAYS AS ((payload ->> 'status')) STORED,
  created_at TEXT GENERATED ALWAYS AS ((payload ->> 'createdAt')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);

CREATE TABLE argus.folder (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  program_id TEXT GENERATED ALWAYS AS ((payload ->> 'programId')) STORED NOT NULL REFERENCES argus.program(id) DEFERRABLE INITIALLY DEFERRED,
  name TEXT GENERATED ALWAYS AS ((payload ->> 'name')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_folder_program_id_idx ON argus.folder (program_id);

CREATE TABLE argus.plan (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  owner_id TEXT GENERATED ALWAYS AS ((payload ->> 'ownerId')) STORED,
  name TEXT GENERATED ALWAYS AS ((payload ->> 'name')) STORED,
  classification TEXT GENERATED ALWAYS AS (CASE WHEN payload ->> 'classification' IN ('C1', 'C2', 'C3', 'C4') THEN payload ->> 'classification' END) STORED,
  status TEXT GENERATED ALWAYS AS ((payload ->> 'status')) STORED,
  version INTEGER GENERATED ALWAYS AS (CAST((payload ->> 'version') AS INTEGER)) STORED,
  sop_date TEXT GENERATED ALWAYS AS ((payload ->> 'sopDate')) STORED,
  created_at TEXT GENERATED ALWAYS AS ((payload ->> 'createdAt')) STORED,
  updated_at TEXT GENERATED ALWAYS AS ((payload ->> 'updatedAt')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_plan_classification_idx ON argus.plan (classification);
CREATE INDEX argus_plan_owner_id_idx ON argus.plan (owner_id);

CREATE TABLE argus.plan_grant (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED NOT NULL REFERENCES argus.plan(id) DEFERRABLE INITIALLY DEFERRED,
  subject_type TEXT GENERATED ALWAYS AS ((payload ->> 'subjectType')) STORED,
  subject_id TEXT GENERATED ALWAYS AS ((payload ->> 'subjectId')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_plan_grant_plan_id_idx ON argus.plan_grant (plan_id);
CREATE INDEX argus_plan_grant_subject_type_subject_id_idx ON argus.plan_grant (subject_type, subject_id);

CREATE TABLE argus.edit_lock (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'planId') IS NOT NULL AND id = (payload ->> 'planId'))
);

CREATE TABLE argus.plan_version (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED NOT NULL REFERENCES argus.plan(id) DEFERRABLE INITIALLY DEFERRED,
  version INTEGER GENERATED ALWAYS AS (CAST((payload ->> 'version') AS INTEGER)) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id')),
  UNIQUE (plan_id, version)
);

CREATE TABLE argus.baseline (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED NOT NULL REFERENCES argus.plan(id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_baseline_plan_id_idx ON argus.baseline (plan_id);

CREATE TABLE argus.scenario (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED NOT NULL REFERENCES argus.plan(id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_scenario_plan_id_idx ON argus.scenario (plan_id);

CREATE TABLE argus.dependency (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  from_plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'fromPlanId')) STORED,
  to_plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'toPlanId')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_dependency_from_plan_id_idx ON argus.dependency (from_plan_id);
CREATE INDEX argus_dependency_to_plan_id_idx ON argus.dependency (to_plan_id);

CREATE TABLE argus.deliverable (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED NOT NULL REFERENCES argus.plan(id) DEFERRABLE INITIALLY DEFERRED,
  status TEXT GENERATED ALWAYS AS ((payload ->> 'status')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_deliverable_plan_id_idx ON argus.deliverable (plan_id);

CREATE TABLE argus.risk (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED NOT NULL REFERENCES argus.plan(id) DEFERRABLE INITIALLY DEFERRED,
  status TEXT GENERATED ALWAYS AS ((payload ->> 'status')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_risk_plan_id_idx ON argus.risk (plan_id);

CREATE TABLE argus.import_job (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  owner_id TEXT GENERATED ALWAYS AS ((payload ->> 'ownerId')) STORED,
  classification TEXT GENERATED ALWAYS AS ((payload ->> 'classification')) STORED,
  status TEXT GENERATED ALWAYS AS ((payload ->> 'status')) STORED,
  committed_plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'committedPlanId')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_import_job_owner_id_idx ON argus.import_job (owner_id);
CREATE INDEX argus_import_job_committed_plan_id_idx ON argus.import_job (committed_plan_id);

CREATE TABLE argus.proposal (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED NOT NULL REFERENCES argus.plan(id) DEFERRABLE INITIALLY DEFERRED,
  status TEXT GENERATED ALWAYS AS ((payload ->> 'status')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_proposal_plan_id_idx ON argus.proposal (plan_id);

CREATE TABLE argus.notification (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  user_id TEXT GENERATED ALWAYS AS ((payload ->> 'userId')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_notification_user_id_idx ON argus.notification (user_id);

CREATE TABLE argus.knowledge_item (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);

CREATE TABLE argus.audit_event (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  actor_id TEXT GENERATED ALWAYS AS ((payload ->> 'actorId')) STORED NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED,
  target_id TEXT GENERATED ALWAYS AS ((payload ->> 'targetId')) STORED NOT NULL,
  resource_id TEXT GENERATED ALWAYS AS ((payload ->> 'resourceId')) STORED,
  action TEXT GENERATED ALWAYS AS ((payload ->> 'action')) STORED NOT NULL,
  origin TEXT GENERATED ALWAYS AS ((payload ->> 'origin')) STORED NOT NULL,
  at TEXT GENERATED ALWAYS AS ((payload ->> 'at')) STORED NOT NULL,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_audit_event_at_idx ON argus.audit_event (at);
CREATE INDEX argus_audit_event_plan_id_at_idx ON argus.audit_event (plan_id, at);
CREATE INDEX argus_audit_event_actor_id_at_idx ON argus.audit_event (actor_id, at);
CREATE INDEX argus_audit_event_target_id_at_idx ON argus.audit_event (target_id, at);

CREATE TABLE argus.access_request (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED,
  status TEXT GENERATED ALWAYS AS ((payload ->> 'status')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_access_request_plan_id_idx ON argus.access_request (plan_id);

CREATE TABLE argus.risk_history (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED,
  risk_id TEXT GENERATED ALWAYS AS ((payload ->> 'riskId')) STORED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id'))
);
CREATE INDEX argus_risk_history_plan_id_idx ON argus.risk_history (plan_id);
CREATE INDEX argus_risk_history_risk_id_idx ON argus.risk_history (risk_id);

CREATE TABLE argus.plan_governance (
  ordinal BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS ((payload ->> 'planId')) STORED NOT NULL REFERENCES argus.plan(id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (jsonb_typeof(payload) = 'object' AND id <> '' AND (payload ->> 'id') IS NOT NULL AND id = (payload ->> 'id')),
  UNIQUE (plan_id)
);

-- Relationships are derived from the same data the API reads and writes.
CREATE VIEW argus.plan_program AS
  SELECT DISTINCT p.id AS plan_id, link.value AS program_id
  FROM argus.plan p CROSS JOIN jsonb_array_elements_text(p.payload -> 'programIds') AS link(value);
CREATE VIEW argus.plan_folder AS
  SELECT DISTINCT p.id AS plan_id, link.value AS folder_id
  FROM argus.plan p CROSS JOIN jsonb_array_elements_text(p.payload -> 'folderIds') AS link(value);
CREATE VIEW argus.user_group AS
  SELECT DISTINCT u.id AS user_id, membership.value AS group_name
  FROM argus.user_account u CROSS JOIN jsonb_array_elements_text(u.payload -> 'groups') AS membership(value);

-- Read contracts for C1 metadata. Consumers never require table privileges.
CREATE VIEW argus.integration_plans_v1 AS
  SELECT id, name, classification, status, version, sop_date, created_at, updated_at
  FROM argus.plan WHERE classification = 'C1';
CREATE VIEW argus.integration_plan_programs_v1 AS
  SELECT link.plan_id, link.program_id, p.name AS program_name
  FROM argus.plan_program link
  JOIN argus.integration_plans_v1 plan ON plan.id = link.plan_id
  JOIN argus.program p ON p.id = link.program_id AND p.classification = 'C1';

CREATE FUNCTION argus.prevent_history_changes() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
  RAISE EXCEPTION 'Historical data is read-only' USING ERRCODE = '55000';
END; $$;
CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON argus.audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION argus.prevent_history_changes();
REVOKE ALL ON SCHEMA argus FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA argus FROM PUBLIC;
