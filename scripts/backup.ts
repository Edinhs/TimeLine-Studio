import { link, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { SqliteStore, PostgresStore, entityKinds, normalizeState, type Store } from '../server/store';
import { lakebasePoolConfig } from '../lib/lakebase';
import type { AppState } from '../shared/types';

const args = process.argv.slice(2);
function option(key: string) {
  const index = args.indexOf(key), value = args[index + 1];
  if (index < 0 || !value || value.startsWith('--')) throw new Error(`Informe o caminho para ${key}.`);
  return value;
}
const hash = (state: AppState) => createHash('sha256').update(JSON.stringify(state)).digest('hex');
let store: Store | undefined;
try {
  if (args.includes('--restore')) {
    const input = resolve(option('--restore')), target = resolve(option('--target'));
    if (existsSync(target)) throw new Error('O destino já existe. Restaure em um novo banco para validar antes de trocar a aplicação.');
    const backup = JSON.parse(await readFile(input, 'utf8')) as { schema: string; state: AppState; sha256: string };
    // Validate the original hash before adding collections absent from older v1 backups.
    const additions = new Set(['accessRequests', 'riskHistory', 'governance']);
    if (backup?.schema !== 'argus-backup-1' || !backup.state || backup.sha256 !== hash(backup.state) || entityKinds.some(k => !Array.isArray(backup.state[k]) && !(additions.has(k) && backup.state[k] === undefined))) throw new Error('Backup inválido ou integridade divergente.');
    const state = normalizeState(structuredClone(backup.state)); state.locks = [];
    await mkdir(dirname(target), { recursive: true });
    const staging = await mkdtemp(resolve(dirname(target), '.argus-restore-'));
    try {
      const stagedDb = resolve(staging, 'restored.sqlite');
      await new SqliteStore(stagedDb, state).close();
      // Link only after SQLite closes and checkpoints; an existing target wins.
      await link(stagedDb, target);
    } finally { await rm(staging, { recursive: true, force: true }); }
    console.log(`Restaurado em novo banco: ${state.plans.length} planos. As reservas de edição foram removidas.`);
  } else {
    const output = resolve(option('--output'));
    const connection = process.env.DATABASE_URL || (process.env.NODE_ENV === 'production' ? lakebasePoolConfig() : undefined);
    if (connection) store = await PostgresStore.open(connection, { migrate: false });
    const path = resolve(process.env.ARGUS_ROOT || '.', process.env.ARGUS_SQLITE_PATH || '.data/argus.sqlite');
    if (!store && !existsSync(path)) throw new Error('Banco local inexistente. Inicie a aplicação antes de criar backup.');
    const state = store ? await store.read(s => s) : SqliteStore.exportSnapshot(path);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify({ schema: 'argus-backup-1', createdAt: new Date().toISOString(), sha256: hash(state), state }, null, 2), { flag: 'wx', mode: 0o600 });
    console.log(`Backup criado: ${state.plans.length} planos, ${state.versions.length} versões. Conteúdo mantém a classificação de origem.`);
  }
} catch (error) { console.error(error instanceof Error ? error.message : 'Falha no backup.'); process.exitCode = 1; }
finally { await store?.close(); }
