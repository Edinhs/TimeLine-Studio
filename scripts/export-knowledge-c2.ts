import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { KnowledgeCorpus } from '../server/knowledge-ingest.js';

const input = resolve('.data/knowledge-corpus.json');
const output = resolve('.data/knowledge-corpus-c2.json');
const corpus = JSON.parse(await readFile(input, 'utf8')) as KnowledgeCorpus;
if (corpus.schemaVersion !== 1 || !Array.isArray(corpus.documents) || !Array.isArray(corpus.chunks)) {
  throw new Error('Corpus local inválido. Reconstrua a base antes de exportar.');
}
const allowed = new Set(['C1', 'C2']);
const documents = corpus.documents.filter(document => allowed.has(document.classification));
const sources = new Set(documents.map(document => document.source));
const chunks = corpus.chunks.filter(chunk => allowed.has(chunk.classification) && sources.has(chunk.source));
if (!chunks.length || chunks.some(chunk => !allowed.has(chunk.classification)) || documents.some(document => !allowed.has(document.classification))) {
  throw new Error('Exportação C2 inválida.');
}
const filtered: KnowledgeCorpus = { ...corpus, documents, chunks };
await writeFile(output, JSON.stringify(filtered), { flag: 'w' });
console.log(`Corpus para homologação C2: ${documents.length} documentos, ${chunks.length} trechos em ${output}.`);
