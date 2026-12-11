-- Transaction ownership and migration bookkeeping live in server/store.ts.
CREATE TABLE argus_write_guard (id INTEGER PRIMARY KEY CHECK (id = 1));
INSERT INTO argus_write_guard (id) VALUES (1);

CREATE TABLE argus_user_account (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);

CREATE TABLE argus_program (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  name TEXT GENERATED ALWAYS AS (json_extract(payload, '$.name')) STORED,
  classification TEXT GENERATED ALWAYS AS (CASE WHEN json_extract(payload, '$.classification') IN ('C1', 'C2', 'C3', 'C4') THEN json_extract(payload, '$.classification') END) STORED,
  status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) STORED,
  created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);

CREATE TABLE argus_folder (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  program_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.programId')) STORED NOT NULL REFERENCES argus_program(id) DEFERRABLE INITIALLY DEFERRED,
  name TEXT GENERATED ALWAYS AS (json_extract(payload, '$.name')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_folder_program_id_idx ON argus_folder (program_id);

CREATE TABLE argus_plan (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  owner_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.ownerId')) STORED,
  name TEXT GENERATED ALWAYS AS (json_extract(payload, '$.name')) STORED,
  classification TEXT GENERATED ALWAYS AS (CASE WHEN json_extract(payload, '$.classification') IN ('C1', 'C2', 'C3', 'C4') THEN json_extract(payload, '$.classification') END) STORED,
  status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) STORED,
  version INTEGER GENERATED ALWAYS AS (CAST(json_extract(payload, '$.version') AS INTEGER)) STORED,
  sop_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.sopDate')) STORED,
  created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) STORED,
  updated_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.updatedAt')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_plan_classification_idx ON argus_plan (classification);
CREATE INDEX argus_plan_owner_id_idx ON argus_plan (owner_id);

CREATE TABLE argus_plan_grant (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED NOT NULL REFERENCES argus_plan(id) DEFERRABLE INITIALLY DEFERRED,
  subject_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.subjectType')) STORED,
  subject_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.subjectId')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_plan_grant_plan_id_idx ON argus_plan_grant (plan_id);
CREATE INDEX argus_plan_grant_subject_type_subject_id_idx ON argus_plan_grant (subject_type, subject_id);

CREATE TABLE argus_edit_lock (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.planId') IS NOT NULL AND id = json_extract(payload, '$.planId'))
);

CREATE TABLE argus_plan_version (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED NOT NULL REFERENCES argus_plan(id) DEFERRABLE INITIALLY DEFERRED,
  version INTEGER GENERATED ALWAYS AS (CAST(json_extract(payload, '$.version') AS INTEGER)) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id')),
  UNIQUE (plan_id, version)
);

CREATE TABLE argus_baseline (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED NOT NULL REFERENCES argus_plan(id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_baseline_plan_id_idx ON argus_baseline (plan_id);

CREATE TABLE argus_scenario (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED NOT NULL REFERENCES argus_plan(id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_scenario_plan_id_idx ON argus_scenario (plan_id);

CREATE TABLE argus_dependency (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  from_plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.fromPlanId')) STORED,
  to_plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.toPlanId')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_dependency_from_plan_id_idx ON argus_dependency (from_plan_id);
CREATE INDEX argus_dependency_to_plan_id_idx ON argus_dependency (to_plan_id);

CREATE TABLE argus_deliverable (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED NOT NULL REFERENCES argus_plan(id) DEFERRABLE INITIALLY DEFERRED,
  status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_deliverable_plan_id_idx ON argus_deliverable (plan_id);

CREATE TABLE argus_risk (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED NOT NULL REFERENCES argus_plan(id) DEFERRABLE INITIALLY DEFERRED,
  status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_risk_plan_id_idx ON argus_risk (plan_id);

CREATE TABLE argus_import_job (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  owner_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.ownerId')) STORED,
  classification TEXT GENERATED ALWAYS AS (json_extract(payload, '$.classification')) STORED,
  status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) STORED,
  committed_plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.committedPlanId')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_import_job_owner_id_idx ON argus_import_job (owner_id);
CREATE INDEX argus_import_job_committed_plan_id_idx ON argus_import_job (committed_plan_id);

CREATE TABLE argus_proposal (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED NOT NULL REFERENCES argus_plan(id) DEFERRABLE INITIALLY DEFERRED,
  status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_proposal_plan_id_idx ON argus_proposal (plan_id);

CREATE TABLE argus_notification (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  user_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.userId')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_notification_user_id_idx ON argus_notification (user_id);

CREATE TABLE argus_knowledge_item (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);

CREATE TABLE argus_audit_event (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  actor_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.actorId')) STORED NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED,
  target_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.targetId')) STORED NOT NULL,
  resource_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.resourceId')) STORED,
  action TEXT GENERATED ALWAYS AS (json_extract(payload, '$.action')) STORED NOT NULL,
  origin TEXT GENERATED ALWAYS AS (json_extract(payload, '$.origin')) STORED NOT NULL,
  at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.at')) STORED NOT NULL,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_audit_event_at_idx ON argus_audit_event (at);
CREATE INDEX argus_audit_event_plan_id_at_idx ON argus_audit_event (plan_id, at);
CREATE INDEX argus_audit_event_actor_id_at_idx ON argus_audit_event (actor_id, at);
CREATE INDEX argus_audit_event_target_id_at_idx ON argus_audit_event (target_id, at);

CREATE TABLE argus_access_request (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED,
  status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_access_request_plan_id_idx ON argus_access_request (plan_id);

CREATE TABLE argus_risk_history (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED,
  risk_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.riskId')) STORED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id'))
);
CREATE INDEX argus_risk_history_plan_id_idx ON argus_risk_history (plan_id);
CREATE INDEX argus_risk_history_risk_id_idx ON argus_risk_history (risk_id);

CREATE TABLE argus_plan_governance (
  ordinal INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) STORED NOT NULL REFERENCES argus_plan(id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (json_type(payload) = 'object' AND id <> '' AND json_extract(payload, '$.id') IS NOT NULL AND id = json_extract(payload, '$.id')),
  UNIQUE (plan_id)
);

-- Relationships are derived from the same data the API reads and writes.
CREATE VIEW argus_plan_program_link AS
  SELECT DISTINCT p.id AS plan_id, link.value AS program_id
  FROM argus_plan p CROSS JOIN json_each(json_extract(p.payload, '$.programIds')) AS link;
CREATE VIEW argus_plan_folder AS
  SELECT DISTINCT p.id AS plan_id, link.value AS folder_id
  FROM argus_plan p CROSS JOIN json_each(json_extract(p.payload, '$.folderIds')) AS link;
CREATE VIEW argus_user_group_membership AS
  SELECT DISTINCT u.id AS user_id, membership.value AS group_name
  FROM argus_user_account u CROSS JOIN json_each(json_extract(u.payload, '$.groups')) AS membership;

-- Read contracts for C1 metadata. Consumers never require table privileges.
CREATE VIEW argus_integration_plans_v1 AS
  SELECT id, name, classification, status, version, sop_date, created_at, updated_at
  FROM argus_plan WHERE classification = 'C1';
CREATE VIEW argus_integration_plan_programs_v1 AS
  SELECT link.plan_id, link.program_id, p.name AS program_name
  FROM argus_plan_program_link link
  JOIN argus_integration_plans_v1 plan ON plan.id = link.plan_id
  JOIN argus_program p ON p.id = link.program_id AND p.classification = 'C1';

CREATE TRIGGER argus_audit_event_no_update BEFORE UPDATE ON argus_audit_event
BEGIN SELECT RAISE(ABORT, 'Historical data is read-only'); END;
CREATE TRIGGER argus_audit_event_no_delete BEFORE DELETE ON argus_audit_event
BEGIN SELECT RAISE(ABORT, 'Historical data is read-only'); END;
CREATE TRIGGER argus_audit_event_no_replace BEFORE INSERT ON argus_audit_event
WHEN EXISTS (SELECT 1 FROM argus_audit_event WHERE id = NEW.id OR ordinal = NEW.ordinal)
BEGIN SELECT RAISE(ABORT, 'Historical data is read-only'); END;
