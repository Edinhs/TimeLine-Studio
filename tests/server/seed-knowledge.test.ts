import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localInitialState, loadKnowledge } from '../../server/seed.js';
import { emptyState } from '../../server/store.js';

describe('instalação local e catálogo editorial', () => {
  it('cria apenas uma identidade local com espaço de trabalho vazio', () => {
    const { users, ...entities } = localInitialState();
    const { users: emptyUsers, ...emptyEntities } = emptyState();
    expect(emptyUsers).toHaveLength(0);
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ id: 'u-owner', email: 'operador@example.invalid' });
    expect(entities).toEqual(emptyEntities);
  });

  it('carrega um índice fornecido pelo operador e substitui trechos pelo ID', () => {
    const root = mkdtempSync(join(tmpdir(), 'timeline-knowledge-'));
    try {
      const state = localInitialState();
      loadKnowledge(state, root);
      expect(state.knowledge).toEqual([]);
      const directory = join(root, 'docs', 'knowledge');
      mkdirSync(directory, { recursive: true });
      const index = join(directory, 'knowledge-index.json');
      writeFileSync(index, JSON.stringify([{ id: 'example', sections: [{ id: 'intro', text: 'Versão 1' }] }]));
      loadKnowledge(state, root);
      writeFileSync(index, JSON.stringify([{ id: 'example', sections: [{ id: 'intro', text: 'Versão 2' }] }]));
      loadKnowledge(state, root);
      expect(state.knowledge).toEqual([expect.objectContaining({ id: 'kb-example-intro', text: 'Versão 2' })]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
