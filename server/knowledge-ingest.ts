import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { access, readFile, readdir } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { Classification } from '../shared/types.js';

export type KnowledgeExtractionMethod = 'pdf-text' | 'pdf-ocr-local' | 'docx' | 'xls' | 'xlsx';
export interface KnowledgeChunk {
  id: string;
  title: string;
  text: string;
  source: string;
  section: string;
  version: string;
  classification: Classification;
  status: 'review_required';
  sha256: string;
  extractionMethod: KnowledgeExtractionMethod;
  ocrConfidence?: number;
  ocrEngine?: string;
}
export interface KnowledgeDocument {
  source: string;
  canonicalSource: string;
  title: string;
  version: string;
  sha256: string;
  classification: Classification;
  editorialStatus: 'validated' | 'pending_validation' | 'unindexed';
  extractionStatus: 'extracted' | 'duplicate' | 'error';
  warnings: string[];
}
export interface KnowledgeCorpus {
  schemaVersion: 1;
  builtAt: string;
  documents: KnowledgeDocument[];
  chunks: KnowledgeChunk[];
}
interface IndexSource {
  sourceFile: string;
  title: string;
  version: string;
  classification: Classification;
  status: 'validated' | 'pending_validation';
}
interface KnowledgeIndex { sources: IndexSource[] }
export interface KnowledgeOcrOptions { pythonPath: string; minConfidence?: number }
export async function verifyLocalOcrRuntime(pythonPath: string): Promise<void> {
  try { await access(pythonPath); }
  catch { throw new Error('OCR local indisponível. Crie o ambiente Python em .data/ocr-venv e instale rapidocr 3.10.0, onnxruntime 1.30.0 e PyMuPDF 1.28.0 antes de usar --ocr.'); }
}
interface OcrCandidate { path: string; page: number; document: KnowledgeDocument }
interface OcrResult { index: number; text?: string; confidence?: number; lines?: number; engine?: string; error?: string }
const EXTENSIONS = new Set(['.pdf', '.docx', '.xls', '.xlsx']);
const C3_OVERRIDES = new Set([
  'pdp-sa-A1 (1).pdf',
  'ePDP_accreditation_request_form.xls',
  'Worldwide_Stellantis_PDP_representative_list__1_.pdf',
  'Education_meeting_list_of_videos-2026__1_.pdf',
]);
const MAX_CHARS = 1800;

function clean(text: string): string {
  return text.replace(/\u0000/g, '').replace(/[ \t]+/g, ' ').replace(/\n[ \t]+/g, '\n').trim();
}
function sha256(buffer: Buffer): string { return createHash('sha256').update(buffer).digest('hex'); }
function classificationOf(name: string, source?: IndexSource): Classification {
  if (C3_OVERRIDES.has(name)) return 'C3';
  return source?.classification ?? 'C3';
}
function splitText(text: string): string[] {
  const paragraphs = clean(text).split(/\n{2,}/).map(clean).filter(Boolean);
  const parts: string[] = [];
  let current = '';
  for (const paragraph of paragraphs) {
    for (let offset = 0; offset < paragraph.length; offset += MAX_CHARS) {
      const piece = paragraph.slice(offset, offset + MAX_CHARS);
      if (current && current.length + piece.length + 2 > MAX_CHARS) { parts.push(current); current = ''; }
      current = current ? `${current}\n\n${piece}` : piece;
    }
  }
  if (current) parts.push(current);
  return parts;
}
function makeChunk(document: KnowledgeDocument, text: string, section: string, method: KnowledgeExtractionMethod, part = 1): KnowledgeChunk {
  return {
    id: createHash('sha256').update(`${document.sha256}\u0000${section}\u0000${part}`).digest('hex').slice(0, 24),
    title: document.title,
    text: clean(text),
    source: document.source,
    section: part > 1 ? `${section} · parte ${part}` : section,
    version: document.version,
    classification: document.classification,
    status: 'review_required',
    sha256: document.sha256,
    extractionMethod: method,
  };
}
function appendText(chunks: KnowledgeChunk[], document: KnowledgeDocument, text: string, section: string, method: KnowledgeExtractionMethod): void {
  splitText(text).forEach((part, index) => chunks.push(makeChunk(document, part, section, method, index + 1)));
}
async function parsePdf(buffer: Buffer, path: string, document: KnowledgeDocument, chunks: KnowledgeChunk[], ocrCandidates: OcrCandidate[]): Promise<void> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, disableFontFace: true });
  const pdf = await loadingTask.promise;
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = clean(content.items.map(item => 'str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '').join(''));
      const images = (page.getOperatorList ? await page.getOperatorList() : undefined)?.fnArray.filter(fn => fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject).length ?? 0;
      if (text.length < 100) document.warnings.push(`Página ${pageNumber}: apenas ${text.length} caracteres extraídos${images ? `; ${images} imagem(ns); possível página predominantemente visual` : ''}. Revisar OCR/elementos visuais.`);
      if (images && text.length < 100) ocrCandidates.push({ path, page: pageNumber, document });
      if (text && !(images && text.length < 100)) appendText(chunks, document, text, `página ${pageNumber}`, 'pdf-text');
    }
  } finally { await loadingTask.destroy(); }
}
const LOCAL_OCR_PYTHON = String.raw`
import json, socket, sys
def deny_network(*args, **kwargs):
    raise RuntimeError('OCR network access disabled')
socket.socket.connect = deny_network
socket.create_connection = deny_network
import fitz, numpy as np
from rapidocr import RapidOCR
from importlib.metadata import version
requests = json.load(sys.stdin)
engine = RapidOCR()
results = []
for index, request in enumerate(requests):
    try:
        with fitz.open(request['path']) as pdf:
            page = pdf[request['page'] - 1]
            pix = page.get_pixmap(alpha=False)
            image = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, 3)
            output = engine(image)
            lines = output.txts or []
            scores = output.scores or []
            results.append({'index': index, 'text': '\n'.join(lines), 'confidence': round(sum(scores) / len(scores), 4) if scores else 0, 'lines': len(lines), 'engine': 'RapidOCR ' + version('rapidocr')})
    except Exception as error:
        results.append({'index': index, 'error': type(error).__name__})
print('__KNOWLEDGE_OCR_JSON__' + json.dumps(results, ensure_ascii=False))
`;
async function runLocalOcr(candidates: OcrCandidate[], pythonPath: string): Promise<OcrResult[]> {
  if (!candidates.length) return [];
  return new Promise((resolve, reject) => {
    const child = spawn(pythonPath, ['-c', LOCAL_OCR_PYTHON], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (value: string) => { stdout += value; });
    child.stderr.setEncoding('utf8').on('data', (value: string) => { stderr += value; });
    child.on('error', reject);
    child.on('close', code => {
      const marker = '__KNOWLEDGE_OCR_JSON__';
      const position = stdout.lastIndexOf(marker);
      if (code !== 0 || position < 0) { reject(new Error(`OCR local falhou (código ${code ?? 'desconhecido'}; diagnóstico ${stderr.includes('ModuleNotFoundError') ? 'dependência Python ausente' : 'consulte ambiente local'}).`)); return; }
      try { resolve(JSON.parse(stdout.slice(position + marker.length).trim()) as OcrResult[]); }
      catch { reject(new Error('OCR local retornou JSON inválido.')); }
    });
    child.stdin.end(JSON.stringify(candidates.map(candidate => ({ path: candidate.path, page: candidate.page }))));
  });
}
function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, code: string) => {
    if (code[0] === '#') { const value = Number.parseInt(code.slice(code[1]?.toLowerCase() === 'x' ? 2 : 1), code[1]?.toLowerCase() === 'x' ? 16 : 10); return Number.isFinite(value) ? String.fromCodePoint(value) : ''; }
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[code] ?? '';
  });
}
function wordText(xml: string): string {
  return clean(xml.replace(/<w:tab\b[^>]*\/?\s*>/g, '\t').replace(/<w:br\b[^>]*\/?\s*>/g, '\n').replace(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g, (_, text: string) => ` ${decodeXml(text)}`).replace(/<[^>]+>/g, ''));
}
async function parseDocx(buffer: Buffer, document: KnowledgeDocument, chunks: KnowledgeChunk[]): Promise<void> {
  const zip = await JSZip.loadAsync(buffer);
  const part = zip.file('word/document.xml');
  if (!part) throw new Error('DOCX sem word/document.xml');
  const xml = await part.async('string');
  const body = xml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/)?.[1] ?? xml;
  let heading = 'início';
  let paragraph = 0;
  let groupStart = 0;
  let group: string[] = [];
  let table = 0;
  const flush = () => {
    if (!group.length) return;
    appendText(chunks, document, group.join('\n\n'), `${heading} · parágrafos ${groupStart}–${paragraph}`, 'docx');
    group = [];
  };
  const blocks = body.match(/<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
  for (const block of blocks) {
    if (block.startsWith('<w:tbl')) {
      flush();
      table++;
      const rows = block.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
      rows.forEach((row, rowIndex) => {
        const cells = row.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
        const text = cells.map((cell, cellIndex) => `${XLSX.utils.encode_col(cellIndex)}: ${wordText(cell)}`).filter(value => !value.endsWith(': ')).join(' | ');
        if (text) appendText(chunks, document, text, `${heading} · tabela ${table}, linha ${rowIndex + 1}`, 'docx');
      });
    } else {
      const text = wordText(block);
      if (!text) continue;
      const isHeading = /<w:pStyle\b[^>]*w:val="(?:Heading|T[ií]tulo|Title)[^\"]*"/i.test(block);
      if (isHeading) { flush(); heading = text.slice(0, 140); }
      if (group.length && group.join('\n\n').length + text.length + 2 > MAX_CHARS) flush();
      paragraph++;
      if (!group.length) groupStart = paragraph;
      group.push(text);
    }
  }
  flush();
  if (!chunks.length) document.warnings.push('DOCX sem texto extraível.');
}
function parseSpreadsheet(buffer: Buffer, document: KnowledgeDocument, chunks: KnowledgeChunk[], method: 'xls' | 'xlsx'): void {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet?.['!ref']) { document.warnings.push(`Aba ${sheetName}: vazia.`); continue; }
    const range = XLSX.utils.decode_range(sheet['!ref']);
    let rows = 0;
    for (let row = range.s.r; row <= range.e.r; row++) {
      const cells: string[] = [];
      for (let col = range.s.c; col <= range.e.c; col++) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
        if (cell?.v === undefined || cell.v === null || cell.v === '') continue;
        const value = clean(String(cell.w ?? cell.v));
        if (value) cells.push(`${XLSX.utils.encode_col(col)}: ${value}`);
      }
      if (!cells.length) continue;
      rows++;
      appendText(chunks, document, cells.join(' | '), `aba ${sheetName} · linha ${row + 1}`, method);
    }
    if (!rows) document.warnings.push(`Aba ${sheetName}: sem células com valor.`);
  }
}
export async function buildKnowledgeCorpus(sourceDir: string, indexPath: string, builtAt = new Date().toISOString(), ocr?: KnowledgeOcrOptions): Promise<KnowledgeCorpus> {
  if (ocr) await verifyLocalOcrRuntime(ocr.pythonPath);
  const index = JSON.parse(await readFile(indexPath, 'utf8')) as KnowledgeIndex;
  const metadata = new Map(index.sources.filter(source => EXTENSIONS.has(extname(source.sourceFile).toLowerCase())).map(source => [source.sourceFile, source]));
  const filenames = (await readdir(sourceDir, { withFileTypes: true })).filter(entry => entry.isFile() && EXTENSIONS.has(extname(entry.name).toLowerCase())).map(entry => entry.name);
  const order = new Map([...metadata.keys()].map((name, index) => [name, index]));
  filenames.sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || a.localeCompare(b));
  const seen = new Map<string, string>();
  const ocrCandidates: OcrCandidate[] = [];
  const corpus: KnowledgeCorpus = { schemaVersion: 1, builtAt, documents: [], chunks: [] };
  for (const name of filenames) {
    if (basename(name) !== name) throw new Error('Nome de arquivo inválido na base de conhecimento.');
    const buffer = await readFile(join(sourceDir, name));
    const hash = sha256(buffer);
    const source = `Nova pasta/${name}`;
    const duplicateOf = seen.get(hash);
    const canonicalDocument = duplicateOf ? corpus.documents.find(item => item.source === duplicateOf) : undefined;
    const indexed = metadata.get(name);
    const canonicalSource = seen.get(hash) ?? source;
    const document: KnowledgeDocument = {
      source, canonicalSource, sha256: hash,
      title: indexed?.title ?? canonicalDocument?.title ?? name,
      version: indexed?.version ?? canonicalDocument?.version ?? 'não identificada',
      classification: canonicalDocument?.classification ?? classificationOf(name, indexed),
      editorialStatus: indexed?.status ?? canonicalDocument?.editorialStatus ?? 'unindexed',
      extractionStatus: seen.has(hash) ? 'duplicate' : 'extracted',
      warnings: [],
    };
    corpus.documents.push(document);
    if (!indexed && !canonicalDocument) document.warnings.push('Fonte ausente do índice editorial; classificação C3 conservadora.');
    if (document.extractionStatus === 'duplicate') { document.warnings.push(`Duplicado exato de ${canonicalSource}.`); continue; }
    seen.set(hash, source);
    const ext = extname(name).toLowerCase();
    try {
      if (ext === '.pdf') await parsePdf(buffer, join(sourceDir, name), document, corpus.chunks, ocrCandidates);
      else if (ext === '.docx') await parseDocx(buffer, document, corpus.chunks);
      else parseSpreadsheet(buffer, document, corpus.chunks, ext === '.xls' ? 'xls' : 'xlsx');
    } catch (error) {
      document.extractionStatus = 'error';
      document.warnings.push(`Falha de extração: ${error instanceof Error ? error.message : String(error)}`);
      corpus.chunks = corpus.chunks.filter(chunk => chunk.source !== source);
    }
  }
  if (ocr && ocrCandidates.length) {
    const results = await runLocalOcr(ocrCandidates, ocr.pythonPath);
    const minimum = ocr.minConfidence ?? 0.65;
    for (const result of results) {
      const candidate = ocrCandidates[result.index];
      if (!candidate) continue;
      const { document, page } = candidate;
      const extracted = clean(result.text ?? '');
      if (result.error) { document.warnings.push(`Página ${page}: OCR local falhou (${result.error}); conteúdo visual não indexado.`); continue; }
      if (extracted.length < 100 || (result.confidence ?? 0) < minimum) {
        document.warnings.push(`Página ${page}: OCR local insuficiente (${extracted.length} caracteres, confiança ${result.confidence ?? 0}); conteúdo visual não indexado.`);
        continue;
      }
      const before = corpus.chunks.length;
      appendText(corpus.chunks, document, extracted, `página ${page} · OCR local`, 'pdf-ocr-local');
      for (const chunk of corpus.chunks.slice(before)) {
        chunk.ocrConfidence = result.confidence;
        chunk.ocrEngine = result.engine;
      }
      document.warnings.push(`Página ${page}: OCR local extraiu ${extracted.length} caracteres em ${result.lines ?? 0} linhas (confiança média ${result.confidence ?? 0}); relações visuais do diagrama não verificadas.`);
    }
  } else if (!ocr) {
    for (const { document, page } of ocrCandidates) document.warnings.push(`Página ${page}: OCR local não ativado; conteúdo visual não indexado.`);
  }
  return corpus;
}
