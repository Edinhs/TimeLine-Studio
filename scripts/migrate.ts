import { lakebasePoolConfig } from '../lib/lakebase.js';
import { PostgresStore } from '../server/store.js';

try {
  const store = await PostgresStore.open(process.env.DATABASE_URL || lakebasePoolConfig());
  await store.close();
  console.log('Migrações PostgreSQL aplicadas.');
} catch (error) {
  // The driver can include connection details in its error message.
  console.error('Não foi possível migrar o banco.', error instanceof Error && !('code' in error) ? error.message : 'Verifique conexão, permissões e integridade dos registros.');
  process.exitCode = 1;
}
