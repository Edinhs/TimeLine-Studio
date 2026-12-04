import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { SqliteStore, PostgresStore, entityKinds, normalizeState, type Store } from '../server/store';
import { lakebasePoolConfig } from '../lib/lakebase';
import type { AppState } from '../shared/types';

const args = process.argv.slice(2); const option = (key: string) => args[args.indexOf(key) + 1];
const hash = (state: AppState) => createHash('sha256').update(JSON.stringify(state)).digest('hex');
let store: Store | undefined;
try {
  if (args.includes('--restore')) {
    const input = resolve(option('--restore')); const targetArg = args.includes('--target') ? option('--target') : undefined;
    if (!targetArg) throw new Error('Restauração exige --target apontando um novo arquivo SQLite.');
    const target = resolve(targetArg); if (existsSync(target)) throw new Error('O destino já existe. Restaure em um novo banco para validar antes de trocar a aplicação.');
    const backup = JSON.parse(await readFile(input, 'utf8')) as { schema: string; state: AppState; sha256: string };
    // Validate the original hash before adding collections absent from older v1 backups.
    const additions = new Set(['accessRequests', 'riskHistory', 'governance']);
    if (backup.schema !== 'argus-backup-1' || backup.sha256 !== hash(backup.state) || entityKinds.some(k => !Array.isArray(backup.state?.[k]) && !(additions.has(k) && backup.state?.[k] === undefined))) throw new Error('Backup inválido ou integridade divergente.');
    const state = normalizeState(structuredClone(backup.state)); state.locks = [];
    store = new SqliteStore(target, state);
    const recovered = await store.read(s => s.plans.length);
    console.log(`Restaurado em novo banco: ${recovered} planos. Reservas expiradas foram removidas.`);
  } else {
    if (!args.includes('--output')) throw new Error('Informe --output backups/nome.json.');
    if (process.env.DATABASE_URL) store = await PostgresStore.open(process.env.DATABASE_URL);
    else if (process.env.NODE_ENV === 'production') store = await PostgresStore.open(lakebasePoolConfig());
    else {
      const path = resolve(process.env.ARGUS_SQLITE_PATH || '.data/argus.sqlite');
      if (!existsSync(path)) throw new Error('Banco local inexistente. Inicie a aplicação antes de criar backup.');
      store = new SqliteStore(path);
    }
    const state = await store.read(s => s); const output = resolve(option('--output'));
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify({ schema: 'argus-backup-1', createdAt: new Date().toISOString(), sha256: hash(state), state }, null, 2), { flag: 'wx', mode: 0o600 });
    console.log(`Backup criado: ${state.plans.length} planos, ${state.versions.length} versões. Conteúdo mantém a classificação de origem.`);
  }
} catch (error) { console.error(error instanceof Error ? error.message : 'Falha no backup.'); process.exitCode = 1; }
finally { await store?.close(); }
