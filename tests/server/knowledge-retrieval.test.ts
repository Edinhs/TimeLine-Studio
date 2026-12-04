import { describe, expect, it } from 'vitest';
import { authorizedKnowledgeChunks, retrieveKnowledge } from '../../server/knowledge-retrieval.js';
import type { KnowledgeCorpus, KnowledgeChunk } from '../../server/knowledge-ingest.js';
import type { User } from '../../shared/types.js';

const user = (c3: boolean) => ({ c3 }) as User;
const chunk = (id: string, text: string, classification: KnowledgeChunk['classification'], source = `${id}.pdf`): KnowledgeChunk => ({
  id, title: id, text, source, section: 'página 1', version: '1', classification,
  status: 'review_required', sha256: id, extractionMethod: 'pdf-text',
});
const corpus: KnowledgeCorpus = { schemaVersion: 1, builtAt: '2026-10-14', documents: [], chunks: [
  chunk('p1', 'P1 identifica expectativas prioritárias no marco. A decisão depende de revisão humana.', 'C2'),
  chunk('unrelated', 'Dados gerais de capacitação.', 'C2'),
  chunk('secret', 'P1 altamente confidencial do projeto.', 'C3'),
  chunk('c4', 'P1 segredo individual.', 'C4'),
] };

describe('recuperação documental', () => {
  it('recupera trecho relevante e preserva a localização da fonte', () => {
    const hits = retrieveKnowledge(corpus, user(false), 'Qual o significado de P1?');
    expect(hits.map(hit => hit.id)).toEqual(['p1']);
    expect(hits[0]).toMatchObject({ source: 'p1.pdf', section: 'página 1' });
  });

  it('filtra C3 antes de ranquear e sempre exclui C4', () => {
    expect(authorizedKnowledgeChunks(corpus, user(false)).map(item => item.id)).toEqual(['p1', 'unrelated']);
    expect(retrieveKnowledge(corpus, user(false), 'P1 confidencial').map(item => item.id)).not.toContain('secret');
    expect(retrieveKnowledge(corpus, user(true), 'P1 confidencial').map(item => item.id)).toContain('secret');
    expect(authorizedKnowledgeChunks(corpus, user(true)).map(item => item.id)).not.toContain('c4');
  });

  it('não inventa fonte para consulta sem correspondência', () => {
    expect(retrieveKnowledge(corpus, user(true), 'zebra submarino')).toEqual([]);
  });
});
