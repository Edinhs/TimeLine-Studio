-- Lakebase/PostgreSQL. Run using the dedicated app database role.
-- v1 intentionally serializes writes; application authorization is mandatory.
-- This migration DOES NOT claim granular RLS; database role cannot be exposed to users.
BEGIN;
CREATE TABLE IF NOT EXISTS argus_guard (id INTEGER PRIMARY KEY CHECK (id=1));
INSERT INTO argus_guard(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS argus_entity (kind TEXT NOT NULL,id TEXT NOT NULL,payload JSONB NOT NULL,PRIMARY KEY(kind,id));
CREATE TABLE IF NOT EXISTS argus_plan_program (plan_id TEXT NOT NULL,program_id TEXT NOT NULL,PRIMARY KEY(plan_id,program_id));
CREATE TABLE IF NOT EXISTS argus_user_group (user_id TEXT NOT NULL,group_name TEXT NOT NULL,PRIMARY KEY(user_id,group_name));
COMMIT;
