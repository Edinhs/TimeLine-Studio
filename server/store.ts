import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import pg from 'pg';
import type { AppState } from '../shared/types.js';
import { enrichAudit } from './audit.js';

export const entityKinds = ['users','programs','folders','plans','grants','locks','versions','baselines','scenarios','dependencies','deliverables','risks','imports','proposals','notifications','knowledge','audit','accessRequests','riskHistory','governance'] as const;
export function emptyState(): AppState { return Object.fromEntries(entityKinds.map(key => [key, []])) as unknown as AppState; }
export function normalizeState(input: AppState): AppState {
  const state = { ...emptyState(), ...input };
  state.risks = state.risks.map(risk => ({ ...risk, revision: risk.revision ?? 1, actions: risk.actions ?? (risk.action ? [{ id: `legacy-action-${risk.id}`, description: risk.action, ownerId: risk.ownerId, dueDate: risk.dueDate, status: 'pending' as const, evidence: '' }] : []) }));
  return state;
}
function observeExistingRisks(state: AppState) {
  const at = new Date().toISOString();
  for (const risk of state.risks) if (!state.riskHistory.some(h => h.riskId === risk.id)) state.riskHistory.push({ id: `observation-${risk.id}`, riskId: risk.id, planId: risk.planId, at, status: risk.status, probability: risk.probability, impact: risk.impact, revision: risk.revision ?? 1 });
}
export interface Store { kind: 'sqlite' | 'postgres'; read<T>(fn: (state: AppState) => T): Promise<T>; transact<T>(fn: (state: AppState) => T | Promise<T>): Promise<T>; close(): Promise<void> }
const idFor = (kind: string, entity: Record<string, unknown>) => String(entity.id ?? (kind === 'locks' ? entity.planId : ''));
const entityMap = (state: AppState) => new Map(entityKinds.flatMap(kind => (state[kind] as unknown as Record<string, unknown>[]).map(entity => [`${kind}:${idFor(kind, entity)}`, { kind, id: idFor(kind,entity), payload: JSON.stringify(entity) }] as const)));

/** The v1 write guard serializes commits across processes. Per-plan CAS and lease checks
 * run inside this transaction. Replace the global guard with per-plan rows after load validation. */
export class SqliteStore implements Store {
  readonly kind = 'sqlite' as const;
  private db: DatabaseSync;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(path: string, initial = emptyState()) {
    if(path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS argus_entity(kind TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(kind,id)); CREATE TABLE IF NOT EXISTS argus_plan_program(plan_id TEXT NOT NULL,program_id TEXT NOT NULL,PRIMARY KEY(plan_id,program_id)); CREATE TABLE IF NOT EXISTS argus_user_group(user_id TEXT NOT NULL,group_name TEXT NOT NULL,PRIMARY KEY(user_id,group_name));');
    if(!(this.db.prepare('SELECT COUNT(*) AS n FROM argus_entity').get() as {n:number}).n) { this.db.exec('BEGIN IMMEDIATE'); try { this.persist(emptyState(),normalizeState(initial)); this.db.exec('COMMIT'); } catch(error) { this.db.exec('ROLLBACK'); throw error; } }
    this.db.exec('BEGIN IMMEDIATE');
    try { const before=this.snapshot(false),state=normalizeState(structuredClone(before));observeExistingRisks(state);this.persist(before,state);this.db.exec('COMMIT'); } catch(error) { this.db.exec('ROLLBACK');throw error; }
  }
  private snapshot(normalize=true): AppState { const state=emptyState(); for(const row of this.db.prepare('SELECT kind,payload FROM argus_entity').all() as unknown as {kind: keyof AppState,payload:string}[]) if(entityKinds.includes(row.kind)) (state[row.kind] as unknown[]).push(JSON.parse(row.payload)); return normalize?normalizeState(state):state; }
  private persist(before: AppState, state: AppState) {
    const previous=entityMap(before), current=entityMap(state);
    const put=this.db.prepare('INSERT INTO argus_entity(kind,id,payload) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET payload=excluded.payload'), del=this.db.prepare('DELETE FROM argus_entity WHERE kind=? AND id=?');
    for(const [key,row] of current) if(previous.get(key)?.payload!==row.payload) put.run(row.kind,row.id,row.payload);
    for(const [key,row] of previous) if(!current.has(key)) del.run(row.kind,row.id);
    const relation=this.db.prepare('INSERT INTO argus_plan_program VALUES(?,?)'),group=this.db.prepare('INSERT INTO argus_user_group VALUES(?,?)'),removePlan=this.db.prepare('DELETE FROM argus_plan_program WHERE plan_id=?'),removeUser=this.db.prepare('DELETE FROM argus_user_group WHERE user_id=?');
    for(const plan of state.plans)if(JSON.stringify(before.plans.find(p=>p.id===plan.id)?.programIds)!==JSON.stringify(plan.programIds)){removePlan.run(plan.id);for(const programId of new Set(plan.programIds))relation.run(plan.id,programId);}
    for(const plan of before.plans)if(!state.plans.some(p=>p.id===plan.id))removePlan.run(plan.id);
    for(const user of state.users)if(JSON.stringify(before.users.find(u=>u.id===user.id)?.groups)!==JSON.stringify(user.groups)){removeUser.run(user.id);for(const name of new Set(user.groups))group.run(user.id,name);}
    for(const user of before.users)if(!state.users.some(u=>u.id===user.id))removeUser.run(user.id);
  }
  read<T>(fn: (state: AppState)=>T): Promise<T> { return this.queue.then(()=>fn(this.snapshot())); }
  transact<T>(fn: (state: AppState)=>T|Promise<T>): Promise<T> {
    const result=this.queue.then(async()=>{ this.db.exec('BEGIN IMMEDIATE'); try { const before=this.snapshot(), state=structuredClone(before); const output=await fn(state); enrichAudit(before,state); this.persist(before,state); this.db.exec('COMMIT'); return output; } catch(error) { this.db.exec('ROLLBACK'); throw error; } });
    this.queue=result.catch(()=>{}); return result;
  }
  async close(){ await this.queue; this.db.close(); }
}

export class PostgresStore implements Store {
  readonly kind='postgres' as const;
  private pool: pg.Pool;
  private constructor(connection:string|pg.PoolConfig){ this.pool=new pg.Pool(typeof connection==='string'?{connectionString:connection,max:10}:connection); }
  static async open(connection:string|pg.PoolConfig){ const store=new PostgresStore(connection); await store.pool.query('CREATE SCHEMA IF NOT EXISTS argus; CREATE TABLE IF NOT EXISTS argus.argus_guard(id INTEGER PRIMARY KEY); INSERT INTO argus.argus_guard(id) VALUES(1) ON CONFLICT DO NOTHING; CREATE TABLE IF NOT EXISTS argus.argus_entity(kind TEXT NOT NULL,id TEXT NOT NULL,payload JSONB NOT NULL,PRIMARY KEY(kind,id)); CREATE TABLE IF NOT EXISTS argus.argus_plan_program(plan_id TEXT NOT NULL,program_id TEXT NOT NULL,PRIMARY KEY(plan_id,program_id)); CREATE TABLE IF NOT EXISTS argus.argus_user_group(user_id TEXT NOT NULL,group_name TEXT NOT NULL,PRIMARY KEY(user_id,group_name));');await store.transact(state=>{observeExistingRisks(state);}); return store; }
  private async snapshot(client:pg.Pool|pg.PoolClient,normalize=true){ const state=emptyState(); const rows=(await client.query('SELECT kind,payload FROM argus.argus_entity')).rows; for(const row of rows) if(entityKinds.includes(row.kind)) (state[row.kind as keyof AppState] as unknown[]).push(row.payload); return normalize?normalizeState(state):state; }
  async read<T>(fn:(state:AppState)=>T){ return fn(await this.snapshot(this.pool)); }
  async transact<T>(fn:(state:AppState)=>T|Promise<T>){
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM argus.argus_guard WHERE id=1 FOR UPDATE');
      const before=await this.snapshot(client,false),state=normalizeState(structuredClone(before)),result=await fn(state);enrichAudit(before,state);const prev=entityMap(before),cur=entityMap(state);
      for(const [key,row] of cur)if(prev.get(key)?.payload!==row.payload)await client.query('INSERT INTO argus.argus_entity(kind,id,payload) VALUES($1,$2,$3::jsonb) ON CONFLICT(kind,id) DO UPDATE SET payload=excluded.payload',[row.kind,row.id,row.payload]);
      for(const [key,row] of prev)if(!cur.has(key))await client.query('DELETE FROM argus.argus_entity WHERE kind=$1 AND id=$2',[row.kind,row.id]);
      for(const plan of state.plans)if(JSON.stringify(before.plans.find(p=>p.id===plan.id)?.programIds)!==JSON.stringify(plan.programIds)){
        await client.query('DELETE FROM argus.argus_plan_program WHERE plan_id=$1',[plan.id]);
        for(const programId of new Set(plan.programIds))await client.query('INSERT INTO argus.argus_plan_program VALUES($1,$2)',[plan.id,programId]);
      }
      for(const plan of before.plans)if(!state.plans.some(p=>p.id===plan.id))await client.query('DELETE FROM argus.argus_plan_program WHERE plan_id=$1',[plan.id]);
      for(const user of state.users)if(JSON.stringify(before.users.find(u=>u.id===user.id)?.groups)!==JSON.stringify(user.groups)){
        await client.query('DELETE FROM argus.argus_user_group WHERE user_id=$1',[user.id]);
        for(const name of new Set(user.groups))await client.query('INSERT INTO argus.argus_user_group VALUES($1,$2)',[user.id,name]);
      }
      for(const user of before.users)if(!state.users.some(u=>u.id===user.id))await client.query('DELETE FROM argus.argus_user_group WHERE user_id=$1',[user.id]);
      await client.query('COMMIT');return result;
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }
  async close(){ await this.pool.end(); }
}
