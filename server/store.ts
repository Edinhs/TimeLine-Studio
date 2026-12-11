import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import pg from 'pg';
import type { AppState } from '../shared/types.js';
import { enrichAudit } from './audit.js';

const tables = {
  users: 'user_account', programs: 'program', folders: 'folder', plans: 'plan',
  grants: 'plan_grant', locks: 'edit_lock', versions: 'plan_version', baselines: 'baseline',
  scenarios: 'scenario', dependencies: 'dependency', deliverables: 'deliverable', risks: 'risk',
  imports: 'import_job', proposals: 'proposal', notifications: 'notification', knowledge: 'knowledge_item',
  audit: 'audit_event', accessRequests: 'access_request', riskHistory: 'risk_history', governance: 'plan_governance',
} satisfies Record<keyof AppState, string>;

export const entityKinds = Object.keys(tables) as (keyof AppState)[];
export function emptyState(): AppState {
  return Object.fromEntries(entityKinds.map(key => [key, []])) as unknown as AppState;
}

export function normalizeState(input: AppState): AppState {
  const state = { ...emptyState(), ...input };
  state.risks = state.risks.map(risk => ({
    ...risk, revision: risk.revision ?? 1,
    actions: risk.actions ?? (risk.action ? [{
      id: `legacy-action-${risk.id}`, description: risk.action, ownerId: risk.ownerId,
      dueDate: risk.dueDate, status: 'pending' as const, evidence: '',
    }] : []),
  }));
  return state;
}

function observeExistingRisks(state: AppState) {
  const observed = new Set(state.riskHistory.map(event => event.riskId));
  const at = new Date().toISOString();
  for (const risk of state.risks) {
    if (!observed.has(risk.id)) state.riskHistory.push({
      id: `observation-${risk.id}`, riskId: risk.id, planId: risk.planId, at, status: risk.status,
      probability: risk.probability, impact: risk.impact, revision: risk.revision ?? 1,
    });
  }
}

export interface Store {
  kind: 'sqlite' | 'postgres';
  read<T>(fn: (state: AppState) => T): Promise<T>;
  transact<T>(fn: (state: AppState) => T | Promise<T>): Promise<T>;
  close(): Promise<void>;
}

type Row = { kind: keyof AppState; id: string; payload: string };
type StoredRow = Omit<Row, 'payload'> & { payload: unknown };
const version = 2;
const schemaFile = (driver: Store['kind']) =>
  readFileSync(new URL(`../migrations/002-${driver}.sql`, import.meta.url), 'utf8');
const pgTable = (kind: keyof AppState) => `argus.${tables[kind]}`;
const sqliteTable = (kind: keyof AppState) => `argus_${tables[kind]}`;
const jsonPayload = (sql: StoredRow['payload']) => typeof sql === 'string' ? JSON.parse(sql) : sql;

function loadRows(rows: StoredRow[], legacy = false): AppState {
  const state = emptyState();
  for (const row of rows) {
    if (!Object.hasOwn(tables, row.kind)) throw new Error('Banco contém um tipo de registro desconhecido.');
    const entity = jsonPayload(row.payload);
    if (legacy && row.id !== (row.kind === 'locks' ? entity?.planId : entity?.id)) {
      throw new Error(`Identificador inconsistente na coleção legada ${row.kind}.`);
    }
    (state[row.kind] as unknown[]).push(entity);
  }
  return state;
}

function rowsOf(state: AppState) {
  const rows = new Map<string, Row>();
  for (const kind of entityKinds) {
    for (const entity of state[kind]) {
      const id = 'id' in entity ? entity.id : kind === 'locks' && 'planId' in entity ? entity.planId : '';
      const key = `${kind}:${id}`;
      if (typeof id !== 'string' || !id || rows.has(key)) throw new Error(`Identificador ausente ou duplicado em ${kind}.`);
      rows.set(key, { kind, id, payload: JSON.stringify(entity) });
    }
  }
  return rows;
}

function diff(before: AppState, current: AppState) {
  const previous = rowsOf(before), next = rowsOf(current);
  const inserts: Row[] = [], updates: Row[] = [], deletes: Row[] = [];
  for (const [key, row] of next) {
    const older = previous.get(key);
    if (!older) inserts.push(row);
    else if (older.payload !== row.payload) updates.push(row);
  }
  for (const [key, row] of previous) if (!next.has(key)) deletes.push(row);
  if ([...updates, ...deletes].some(row => row.kind === 'audit')) throw new Error('Histórico de auditoria permite apenas inclusões.');
  return { inserts, updates, deletes };
}

const selectState = (table: typeof pgTable) =>
  entityKinds.map(kind => `SELECT '${kind}' AS kind, id, payload, ordinal FROM ${table(kind)}`)
    .join(' UNION ALL ') + ' ORDER BY kind, ordinal';

export class SqliteStore implements Store {
  readonly kind = 'sqlite' as const;
  private db: DatabaseSync;
  private queue: Promise<unknown> = Promise.resolve();

  static exportSnapshot(path: string): AppState {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      db.exec('PRAGMA busy_timeout=5000; BEGIN');
      const names = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row => row.name));
      if (names.has('argus_schema_migrations')) {
        const installed = db.prepare('SELECT max(version) AS version FROM argus_schema_migrations').get()?.version;
        if (installed !== version) throw new Error(`Versão SQLite incompatível: ${installed}.`);
        return normalizeState(loadRows(db.prepare(selectState(sqliteTable)).all() as StoredRow[]));
      }
      if (!names.has('argus_entity')) throw new Error('O arquivo não contém um banco TimeLine Studio.');
      return normalizeState(loadRows(db.prepare('SELECT kind,id,payload FROM argus_entity ORDER BY rowid').all() as StoredRow[], true));
    } finally { db.close(); }
  }

  constructor(path: string, initial = emptyState()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    try {
      this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
      this.db.exec('CREATE TABLE IF NOT EXISTS argus_schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
      const row = this.db.prepare('SELECT max(version) AS version FROM argus_schema_migrations').get();
      const installed = Number(row?.version ?? 0);
      if (installed === 0) this.migrate(initial);
      else if (installed !== version) throw new Error(`Versão SQLite incompatível: ${installed}.`);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private migrate(initial: AppState) {
    const legacy = this.db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='argus_entity'").get();
    const rows = legacy ? this.db.prepare('SELECT kind,id,payload FROM argus_entity ORDER BY rowid').all() : [];
    const state = normalizeState(rows.length ? loadRows(rows as StoredRow[], true) : structuredClone(initial));
    observeExistingRisks(state);
    this.db.exec(schemaFile(this.kind));
    this.persist(emptyState(), state);
    if (legacy) {
      for (const op of ['INSERT', 'UPDATE', 'DELETE']) {
        this.db.exec(`CREATE TRIGGER argus_legacy_no_${op.toLowerCase()} BEFORE ${op} ON argus_entity
          BEGIN SELECT RAISE(ABORT, 'Legacy storage is read-only'); END;`);
      }
    }
    this.db.prepare('INSERT INTO argus_schema_migrations VALUES (?, ?)').run(version, new Date().toISOString());
  }

  private snapshot() {
    return loadRows(this.db.prepare(selectState(sqliteTable)).all() as StoredRow[]);
  }

  private persist(before: AppState, state: AppState) {
    const { inserts, updates, deletes } = diff(before, state);
    for (const row of inserts) this.db.prepare(`INSERT INTO ${sqliteTable(row.kind)} (id,payload) VALUES (?,?)`).run(row.id, row.payload);
    for (const row of updates) this.db.prepare(`UPDATE ${sqliteTable(row.kind)} SET payload=? WHERE id=?`).run(row.payload, row.id);
    for (const row of deletes) this.db.prepare(`DELETE FROM ${sqliteTable(row.kind)} WHERE id=?`).run(row.id);
  }

  read<T>(fn: (state: AppState) => T): Promise<T> {
    return this.queue.then(() => fn(normalizeState(this.snapshot())));
  }

  transact<T>(fn: (state: AppState) => T | Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const before = this.snapshot(), state = normalizeState(structuredClone(before));
        const pending = fn(state);
        const output = pending instanceof Promise ? await pending : pending;
        enrichAudit(before, state);
        this.persist(before, state);
        this.db.exec('COMMIT');
        return output;
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    });
    this.queue = result.catch(() => {});
    return result;
  }

  async close() {
    await this.queue;
    this.db.close();
  }
}

export class PostgresStore implements Store {
  readonly kind = 'postgres' as const;
  private pool: pg.Pool;

  private constructor(connection: string | pg.PoolConfig) {
    this.pool = new pg.Pool({
      max: 10, connectionTimeoutMillis: 10000,
      ...(typeof connection === 'string' ? { connectionString: connection } : connection),
    });
    this.pool.on('error', error => console.error('Conexão PostgreSQL ociosa encerrada.', error.name));
  }

  static async open(connection: string | pg.PoolConfig, { migrate = true } = {}) {
    const store = new PostgresStore(connection);
    try {
      if (migrate) await store.migrate();
      else {
        const schema = await store.pool.query('SELECT max(version) AS version FROM argus.schema_migrations');
        if (schema.rows[0]?.version !== version) throw new Error('Execute npm run db:migrate antes de iniciar o aplicativo.');
      }
      return store;
    } catch (error) {
      await store.close();
      if (!migrate && (error as {code?: string}).code === '42P01') {
        throw new Error('Execute npm run db:migrate antes de iniciar o aplicativo.', { cause: error });
      }
      throw error;
    }
  }

  private async migrate() {
    await this.transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(1095911253, 2)');
      await client.query(`CREATE SCHEMA IF NOT EXISTS argus;
        CREATE TABLE IF NOT EXISTS argus.schema_migrations (version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL)`);
      const installed = (await client.query('SELECT max(version) AS version FROM argus.schema_migrations')).rows[0]?.version;
      if (installed === version) return;
      if (installed !== null) throw new Error(`Versão PostgreSQL incompatível: ${installed}.`);

      let state = emptyState();
      let populated = false;
      const legacy = [];
      for (const table of ['argus.argus_entity', 'public.argus_entity']) {
        const existing = await client.query('SELECT to_regclass($1) AS relation', [table]);
        if (!existing.rows[0].relation) continue;
        await client.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
        const result = await client.query<StoredRow>(`SELECT kind,id,payload FROM ${table} ORDER BY ctid`);
        legacy.push(table);
        if (!result.rows.length) continue;
        if (populated) throw new Error('Há dados legados tanto em argus quanto em public. Reconcilie as duas origens antes da migração.');
        state = loadRows(result.rows, true);
        populated = true;
      }
      state = normalizeState(state);
      observeExistingRisks(state);
      await client.query(schemaFile(this.kind));
      await this.persist(client, emptyState(), state);
      for (const table of legacy) {
        await client.query(`CREATE TRIGGER argus_legacy_read_only
          BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ${table}
          FOR EACH STATEMENT EXECUTE FUNCTION argus.prevent_history_changes()`);
      }
      await client.query('INSERT INTO argus.schema_migrations VALUES ($1, now())', [version]);
    });
  }

  private async snapshot(client: pg.Pool | pg.PoolClient) {
    return loadRows((await client.query<StoredRow>(selectState(pgTable))).rows);
  }

  private async persist(client: pg.PoolClient, before: AppState, state: AppState) {
    const { inserts, updates, deletes } = diff(before, state);
    for (const row of inserts) await client.query(`INSERT INTO ${pgTable(row.kind)} (id,payload) VALUES ($1,$2::jsonb)`, [row.id, row.payload]);
    for (const row of updates) await client.query(`UPDATE ${pgTable(row.kind)} SET payload=$2::jsonb WHERE id=$1`, [row.id, row.payload]);
    for (const row of deletes) await client.query(`DELETE FROM ${pgTable(row.kind)} WHERE id=$1`, [row.id]);
  }

  private async transaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    let failedRollback: Error | undefined;
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); }
      catch { failedRollback = new Error('Falha ao desfazer transação PostgreSQL.'); }
      throw error;
    } finally {
      client.release(failedRollback);
    }
  }

  async read<T>(fn: (state: AppState) => T): Promise<T> {
    return fn(normalizeState(await this.snapshot(this.pool)));
  }

  async transact<T>(fn: (state: AppState) => T | Promise<T>): Promise<T> {
    return this.transaction(async client => {
      await client.query('SELECT id FROM argus.write_guard WHERE id=1 FOR UPDATE');
      const before = await this.snapshot(client), state = normalizeState(structuredClone(before));
      const result = await fn(state);
      enrichAudit(before, state);
      await this.persist(client, before, state);
      return result;
    });
  }

  async close() {
    await this.pool.end();
  }
}
