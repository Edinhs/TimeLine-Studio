import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { audit } from '../../server/domain';
import { PostgresStore, SqliteStore } from '../../server/store';
import { demoSeed } from '../fixtures/demo-seed';

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true });
});

const legacyEntity = 'CREATE TABLE argus_entity (kind TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(kind,id))';
const event = () => ({
  id: 'existing-event', actorId: 'u-owner', action: 'plan.save', targetId: 'plan-csuv', origin: 'manual',
  at: '2026-01-01T12:00:00.000Z', summary: 'Histórico sintético',
});

it('migra SQLite v1 preservando registros e reconstrói os vínculos, com auditoria imutável', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'argus-migration-'));
  directories.push(directory);
  const path = join(directory, 'legacy.sqlite');
  const state = demoSeed();
  state.audit.push(event());
  const plan = state.plans.find(p => p.id === 'plan-csuv')!;
  plan.classification = 'C1';
  const database = new DatabaseSync(path);
  database.exec(legacyEntity + '; CREATE TABLE argus_plan_program(plan_id TEXT,program_id TEXT); CREATE TABLE argus_user_group(user_id TEXT,group_name TEXT);');
  for (const [kind, rows] of Object.entries(state)) for (const row of rows) {
    database.prepare('INSERT INTO argus_entity VALUES (?, ?, ?)').run(kind, row.id ?? row.planId, JSON.stringify(row));
  }
  database.close();

  for (let i = 0; i < 2; i++) {
    const store = new SqliteStore(path);
    try {
      expect(await store.read(value => value.plans)).toEqual(state.plans);
      expect(await store.read(value => value.audit)).toEqual([event()]);
      await expect(store.transact(value => { value.audit[0].summary = 'Alterado'; })).rejects.toThrow(/auditoria/);
    } finally { await store.close(); }
  }

  const migrated = new DatabaseSync(path);
  try {
    expect(migrated.prepare('SELECT version FROM argus_schema_migrations').get()?.version).toBe(2);
    expect(migrated.prepare('SELECT id FROM argus_integration_plans_v1').all().map(row => row.id)).toEqual([plan.id]);
    expect(migrated.prepare('SELECT program_id FROM argus_plan_program_link WHERE plan_id = ?').all(plan.id).map(row => row.program_id)).toEqual(plan.programIds);
    expect(() => migrated.exec('DELETE FROM argus_audit_event')).toThrow(/read-only/);
    expect(() => migrated.exec('INSERT OR REPLACE INTO argus_audit_event (id,payload) SELECT id,payload FROM argus_audit_event')).toThrow(/read-only/);
    expect(() => migrated.exec('DELETE FROM argus_entity')).toThrow(/read-only/);
    expect(migrated.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally { migrated.close(); }
});

it('desfaz toda a migração SQLite quando encontra uma chave legada inconsistente', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'argus-migration-invalid-'));
  directories.push(directory);
  const path = join(directory, 'legacy.sqlite');
  const database = new DatabaseSync(path);
  try {
    database.exec(legacyEntity);
    database.prepare('INSERT INTO argus_entity VALUES (?, ?, ?)').run('plans', 'id-incorreto', JSON.stringify(demoSeed().plans[0]));
    expect(() => new SqliteStore(path)).toThrow(/Identificador inconsistente/);
    expect(database.prepare("SELECT name FROM sqlite_schema WHERE name IN ('argus_schema_migrations','argus_plan','argus_entity')").all().map(row => row.name)).toEqual(['argus_entity']);
  } finally { database.close(); }
});

const testUrl = process.env.ARGUS_TEST_POSTGRES_URL;
describe.skipIf(!testUrl)('PostgreSQL 17', () => {
  // Each case owns a newly named database. The supplied URL is only used to create it.
  async function withDatabase(fn: (url: string, client: pg.Client) => Promise<void>) {
    const admin = new pg.Client(testUrl);
    await admin.connect();
    const name = `argus_test_${randomUUID().replaceAll('-', '')}`;
    const url = new URL(testUrl!);
    url.pathname = `/${name}`;
    try {
      await admin.query(`CREATE DATABASE ${name}`);
      const client = new pg.Client(url.href);
      try { await client.connect(); await fn(url.href, client); }
      finally { await client.end(); }
    } finally {
      try { await admin.query(`DROP DATABASE IF EXISTS ${name}`); }
      finally { await admin.end(); }
    }
  }

  it('instala em banco limpo, serializa escritores e mantém histórico append-only', async () => withDatabase(async (url, client) => {
    await expect(PostgresStore.open(url, { migrate: false })).rejects.toThrow(/db:migrate/);
    const installer = await PostgresStore.open(url);
    const otherInstaller = await PostgresStore.open(url);
    const seed = demoSeed();
    try { await installer.transact(state => Object.assign(state, structuredClone(seed))); }
    finally { await Promise.all([installer.close(), otherInstaller.close()]); }

    const writer = await PostgresStore.open(url, { migrate: false });
    const other = await PostgresStore.open(url, { migrate: false });
    try {
      const work = (store: PostgresStore) => store.transact(async state => {
        const plan = state.plans[0];
        const current = plan.version;
        await new Promise(resolve => setTimeout(resolve, 10));
        plan.version = current + 1;
        audit(state, state.users[0], 'plan.save', plan.id, 'Caso sintético');
      });
      await Promise.all([work(writer), work(other)]);
      expect(await writer.read(s => s.plans[0].version)).toBe(seed.plans[0].version + 2);
      expect(await writer.read(s => s.audit)).toHaveLength(2);
      await expect(writer.transact(s => { s.audit.pop(); })).rejects.toThrow(/auditoria/);
      for (const sql of ['DELETE FROM argus.audit_event', 'TRUNCATE argus.audit_event']) {
        await expect(client.query(sql)).rejects.toThrow(/read-only/);
      }
      await expect(writer.transact(s => {
        s.folders.push({ id: 'orphan', programId: 'missing', name: 'Órfão', order: 0 });
        audit(s, s.users[0], 'folder.create', 'missing', 'Esta transação deve ser revertida.');
      })).rejects.toThrow(/foreign key/);
      expect(await writer.read(s => s.audit)).toHaveLength(2);
    } finally { await Promise.all([writer.close(), other.close()]); }
  }));

  it('importa o esquema public legado e impede que uma versão antiga volte a gravar', async () => withDatabase(async (url, client) => {
    await client.query(readFileSync(new URL('../../migrations/001-initial.sql', import.meta.url), 'utf8'));
    const plan = { ...demoSeed().plans[0], classification: 'C1' };
    for (const [kind, record] of [['plans', plan], ['audit', event()]] as const) {
      await client.query('INSERT INTO public.argus_entity VALUES ($1,$2,$3)', [kind, record.id, record]);
    }
    const store = await PostgresStore.open(url);
    try {
      expect(await store.read(s => s.plans[0])).toEqual(plan);
      expect(await store.read(s => s.audit)).toEqual([event()]);
      expect((await client.query('SELECT id FROM argus.integration_plans_v1')).rows).toEqual([{ id: plan.id }]);
      await client.query('CREATE ROLE integration_reader NOLOGIN');
      try {
        await client.query('GRANT USAGE ON SCHEMA argus TO integration_reader; GRANT SELECT ON argus.integration_plans_v1 TO integration_reader; SET ROLE integration_reader');
        expect((await client.query('SELECT id FROM argus.integration_plans_v1')).rowCount).toBe(1);
        await expect(client.query('SELECT payload FROM argus.plan')).rejects.toThrow(/permission denied/);
      } finally {
        await client.query('RESET ROLE; DROP OWNED BY integration_reader; DROP ROLE integration_reader');
      }
      await expect(client.query('DELETE FROM public.argus_entity')).rejects.toThrow(/read-only/);
    } finally { await store.close(); }
  }));

  it('recusa origens PostgreSQL conflitantes e preserva os dois conjuntos legados', async () => withDatabase(async (url, client) => {
    await client.query(`CREATE SCHEMA argus; ${legacyEntity}; CREATE TABLE argus.argus_entity (LIKE public.argus_entity INCLUDING ALL)`);
    await client.query('INSERT INTO public.argus_entity VALUES ($1,$2,$3);', ['audit', event().id, event()]);
    await client.query('INSERT INTO argus.argus_entity VALUES ($1,$2,$3);', ['audit', event().id, event()]);
    await expect(PostgresStore.open(url)).rejects.toThrow(/tanto em argus quanto em public/);
    expect((await client.query("SELECT to_regclass('argus.schema_migrations') AS ledger")).rows[0].ledger).toBeNull();
  }));
});
