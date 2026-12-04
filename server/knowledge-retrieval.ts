import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { User } from '../shared/types.js';
import type { Config } from './config.js';
import { readUpload } from './integrations.js';
import type { KnowledgeChunk, KnowledgeCorpus } from './knowledge-ingest.js';

const stopwords = new Set('a o e de da do das dos em no na nos nas um uma uns umas que como qual quais para por com sem sobre este esta isso ser ter the and for with what how from where is are can does gli dei delle che come quale per con del della un una'.split(' '));
const aliases: Record<string, string[]> = {
  combinado: ['combined'], combined: ['combinado'], marco: ['milestone'], marcos: ['milestones'],
  entregaveis: ['deliverables'], deliverables: ['entregaveis'], evolucoes: ['evolutions'],
  mudou: ['evolutions', 'changes'], mudancas: ['evolutions', 'changes'],
  credenciamento: ['accreditation'], acreditacao: ['accreditation'], representantes: ['representative'],
  fases: ['phases'], confidencialidade: ['confidentiality'], treinamento: ['training'],
  acesso: ['access'], revisoes: ['reviews'],
};
const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const terms = (value: string) => [...new Set((fold(value).match(/[a-z0-9]{2,}/g) ?? []).filter(term => !stopwords.has(term)))];

/** The corpus is loaded once per process. No source text is placed in bootstrap responses. */
export async function loadKnowledgeCorpus(config: Config): Promise<KnowledgeCorpus | undefined> {
  const path = config.knowledgeCorpusPath ?? (config.production ? undefined : resolve(config.root, '.data/knowledge-corpus.json'));
  if (!path) return undefined;
  let raw: Buffer;
  try {
    raw = path.startsWith('/Volumes/') ? await readUpload(config, path) : await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !config.knowledgeCorpusPath) return undefined;
    throw error;
  }
  const corpus = JSON.parse(raw.toString('utf8')) as KnowledgeCorpus;
  if (corpus.schemaVersion !== 1 || !Array.isArray(corpus.chunks) || corpus.chunks.length > 50000 || !Array.isArray(corpus.documents) ||
      corpus.chunks.some(chunk => !chunk || typeof chunk.id !== 'string' || typeof chunk.text !== 'string' ||
        chunk.text.length > 5000 || typeof chunk.source !== 'string' || !['C1', 'C2', 'C3', 'C4'].includes(chunk.classification))) {
    throw new Error('Índice de conhecimento inválido ou incompatível.');
  }
  return corpus;
}

export function authorizedKnowledgeChunks(corpus: KnowledgeCorpus | undefined, user: User): KnowledgeChunk[] {
  if (!corpus) return [];
  return corpus.chunks.filter(chunk => chunk.classification === 'C1' || chunk.classification === 'C2' || chunk.classification === 'C3' && user.c3);
}

/** Small-corpus BM25 with title and location boosts, then source diversity. */
export function retrieveKnowledge(corpus: KnowledgeCorpus | undefined, user: User, query: string, limit = 8): KnowledgeChunk[] {
  const allowed = authorizedKnowledgeChunks(corpus, user);
  const queryTerms = [...new Set(terms(query).flatMap(term => [term, ...(aliases[term] ?? [])]))];
  if (!queryTerms.length || !allowed.length) return [];
  const indexed = allowed.map(chunk => ({ chunk, body: terms(chunk.text), heading: terms(`${chunk.title} ${chunk.section} ${chunk.source}`) }));
  const averageLength = Math.max(1, indexed.reduce((sum, item) => sum + item.body.length, 0) / indexed.length);
  const documentBySource = new Map(corpus?.documents.map(document => [document.source, document]) ?? []);
  const df = new Map(queryTerms.map(term => [term, indexed.filter(item => item.body.includes(term) || item.heading.includes(term)).length]));
  const ranked = indexed.map(item => {
    const body = fold(item.chunk.text);
    const heading = fold(`${item.chunk.title} ${item.chunk.section} ${item.chunk.source}`);
    let score = 0;
    for (const term of queryTerms) {
      const idf = Math.log(1 + (indexed.length - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5));
      const occurrences = (body.match(new RegExp(`\\b${term}\\b`, 'g')) ?? []).length;
      const weight = occurrences * 2.2 / (occurrences + 1.2 * (0.25 + 0.75 * item.body.length / averageLength));
      score += idf * (weight + (heading.includes(term) ? 1.7 : 0));
    }
    const phrase = fold(query).trim();
    if (phrase.length >= 5 && body.includes(phrase)) score += 4;
    const document = documentBySource.get(item.chunk.source);
    if (document?.editorialStatus === 'validated') score *= 1.15;
    if (item.chunk.extractionMethod === 'docx') score *= 0.85;
    if (/hist[oó]rico de vers[oõ]es|perguntas de revis[aã]o/i.test(item.chunk.section)) score *= 0.55;
    return { chunk: item.chunk, score };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id));
  const chosen: KnowledgeChunk[] = [];
  const bySource = new Map<string, number>();
  const add = (chunk: KnowledgeChunk) => {
    if (chosen.some(item => item.id === chunk.id) || (bySource.get(chunk.source) ?? 0) >= 2) return;
    chosen.push(chunk);
    bySource.set(chunk.source, (bySource.get(chunk.source) ?? 0) + 1);
  };
  // Keep a corporate PDF in context when it has meaningful lexical support;
  // teaching notes can then be compared against the original reference.
  if (ranked.length && limit >= 3) {
    const bestPdf = ranked.find(item => item.chunk.extractionMethod === 'pdf-text' && item.score >= ranked[0].score * 0.25);
    if (bestPdf) add(bestPdf.chunk);
  }
  for (const item of ranked) {
    add(item.chunk);
    if (chosen.length >= limit) break;
  }
  return chosen;
}
