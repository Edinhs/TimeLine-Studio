import { afterEach, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { SqliteStore, normalizeState } from '../../server/store';
import { demoSeed } from '../fixtures/demo-seed';
import { emptyGovernance } from '../../shared/governance-types';
import { audit } from '../../server/domain';
import type { AppState } from '../../shared/types';

const directories: string[] = [];
afterEach(async () => { for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true }); });

it('normaliza dados antigos sem criar responsabilidades ou aprovações presumidas', () => {
  const old = demoSeed(); delete (old as Partial<AppState>).governance;
  const before = structuredClone(old), normalized = normalizeState(old);
  expect(normalized.governance).toEqual([]);
  expect(normalized.plans).toEqual(old.plans);
  expect(old).toEqual(before);
});

it('persiste governança e auditoria na mesma transação e desfaz gravação que falha', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'argus-governance-storage-')); directories.push(directory);
  const path = join(directory, 'storage.sqlite'), store = new SqliteStore(path, demoSeed());
  try {
    await store.transact(state => {
      const governance = emptyGovernance('plan-csuv'); governance.revision = 1;
      governance.raid.push({ id: 'issue-test', kind: 'issue', title: 'Problema sintético', description: '', ownerId: 'u-owner', dueDate: '2026-10-10', status: 'open', response: '', evidence: '' });
      state.governance.push(governance); audit(state, state.users[0], 'governance.configure', 'plan-csuv', 'Configuração de gestão');
    });
    await expect(store.transact(state => { state.governance[0].revision = 99; throw new Error('rollback sintético'); })).rejects.toThrow('rollback');
  } finally { await store.close(); }
  const reopened = new SqliteStore(path);
  try {
    const state = await reopened.read(value => value);
    expect(state.governance[0].revision).toBe(1);
    expect(state.governance[0].raid[0].title).toBe('Problema sintético');
    const event = state.audit.find(value => value.action === 'governance.configure')!;
    expect(event.planId).toBe('plan-csuv');
    expect(event.changes?.some(value => value.field.endsWith('.title') && value.after === 'Problema sintético')).toBe(true);
  } finally { await reopened.close(); }
});

it('restaura backup anterior à coleção de governança validando hash original', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'argus-governance-backup-')); directories.push(directory);
  const old = demoSeed(); delete (old as Partial<AppState>).governance;
  const sha256 = createHash('sha256').update(JSON.stringify(old)).digest('hex');
  const backup = join(directory, 'old.json'), target = join(directory, 'restored.sqlite');
  await writeFile(backup, JSON.stringify({ schema: 'argus-backup-1', state: old, sha256 }));
  const result = spawnSync(process.execPath, ['--import', 'tsx', resolve('scripts/backup.ts'), '--restore', backup, '--target', target], { encoding: 'utf8', cwd: process.cwd(), env: { ...process.env, NODE_ENV: 'test', ARGUS_ROOT: directory } });
  expect(result.status, result.stderr).toBe(0);
  const store = new SqliteStore(target);
  try {
    expect(await store.read(state => state.governance)).toEqual([]);
    expect(await store.read(state => state.plans.length)).toBe(old.plans.length);
  } finally { await store.close(); }
});
