import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { buildKnowledgeCorpus, verifyLocalOcrRuntime } from '../../server/knowledge-ingest.js';

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true }))); });

describe('knowledge ingestion', () => {
  it('rejects optional OCR when its isolated Python runtime is absent', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'knowledge-ingest-'));
    directories.push(dir);
    await expect(verifyLocalOcrRuntime(join(dir, 'missing-python'))).rejects.toThrow('OCR local indisponível');
  });
  it('keeps spreadsheet row provenance, conservative C3 and exact-file deduplication', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'knowledge-ingest-'));
    directories.push(dir);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Term', 'Meaning'], ['SHRM', 'Readiness']]), 'Glossary');
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    await writeFile(join(dir, 'glossary.xlsx'), buffer);
    await writeFile(join(dir, 'copy.xlsx'), buffer);
    const indexPath = join(dir, 'index.json');
    await writeFile(indexPath, JSON.stringify({ sources: [{ sourceFile: 'glossary.xlsx', title: 'Glossary', version: 'v1', classification: 'C2', status: 'validated' }] }));
    const corpus = await buildKnowledgeCorpus(dir, indexPath, '2026-10-14T00:00:00Z');
    expect(corpus.documents).toHaveLength(2);
    expect(corpus.documents.find(doc => doc.source.endsWith('copy.xlsx'))?.extractionStatus).toBe('duplicate');
    expect(corpus.documents.every(doc => doc.classification === 'C2')).toBe(true);
    expect(corpus.chunks.map(chunk => chunk.section)).toContain('aba Glossary · linha 2');
    expect(corpus.chunks.every(chunk => chunk.status === 'review_required')).toBe(true);
    expect(corpus.chunks.some(chunk => chunk.text.includes('A: SHRM | B: Readiness'))).toBe(true);
  });

  it('extracts DOCX paragraphs and table rows without losing their section', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'knowledge-ingest-'));
    directories.push(dir);
    const zip = new JSZip();
    zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Milestones</w:t></w:r></w:p><w:p><w:r><w:t>First paragraph.</w:t></w:r></w:p><w:p><w:r><w:t>Second paragraph.</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>PM</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Pre-contract</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`);
    await writeFile(join(dir, 'study.docx'), await zip.generateAsync({ type: 'nodebuffer' }));
    const indexPath = join(dir, 'index.json');
    await writeFile(indexPath, JSON.stringify({ sources: [{ sourceFile: 'study.docx', title: 'Study', version: 'v1', classification: 'C2', status: 'pending_validation' }] }));
    const corpus = await buildKnowledgeCorpus(dir, indexPath);
    expect(corpus.documents[0].extractionStatus).toBe('extracted');
    expect(corpus.chunks.some(chunk => chunk.section.includes('Milestones') && chunk.text.includes('First paragraph.') && chunk.text.includes('Second paragraph.'))).toBe(true);
    expect(corpus.chunks.some(chunk => chunk.section.includes('tabela 1, linha 1') && chunk.text.includes('A: PM | B: Pre-contract'))).toBe(true);
  });
});
