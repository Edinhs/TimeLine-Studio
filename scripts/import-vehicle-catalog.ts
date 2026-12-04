import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { loadImage } from '@napi-rs/canvas';
import type { VehicleCatalogImage, VehicleCatalogModel } from '../shared/vehicle-catalog.js';

// Explicit operator import of the reviewed public manifests. No runtime image proxy or scheduled fetch.
interface RawVersion { key: string; label: string; imageUrl?: string; sourceUrl: string; imageSourceUrl?: string; imageYearConfirmed: boolean }
interface RawModel { modelId: VehicleCatalogModel['modelId']; modelLabel: string; status: VehicleCatalogModel['status']; versions: RawVersion[]; sourceUrls: string[]; checkedAt: string; notes: string[]; specialEditions?: {label:string;sourceUrl:string}[]; previewImageUrl?: string; previewSourceUrl?: string }
const root = process.cwd(), out = resolve(root, 'web/public/assets/vehicles/catalog');
const raw: RawModel[] = (await Promise.all(['fiat', 'jeep'].map(async brand => JSON.parse(await readFile(resolve(root, `docs/research/${brand}-2027.json`), 'utf8')) as RawModel[]))).flat();
const expected = ['fiat-argo','fiat-argo-x','fiat-cronos','fiat-toro','fiat-mobi','fiat-fiorino','fiat-strada','jeep-compass','jeep-renegade','jeep-avenger','jeep-commander'];
if (raw.length !== expected.length || new Set(raw.map(m => m.modelId)).size !== expected.length || raw.some(m => !expected.includes(m.modelId))) throw new Error('Manifest must contain the eleven reviewed models exactly once.');
const allowedHosts = new Set(['www.fiat.com.br','www.jeep.com.br','stellantis3.dam-broadcast.com','www.media.stellantis.com','media.stellantis.com','nocache.media.stellantis.com']);
const assetRecords: {id:string;path:string;url:string;source:string;sha256:string;bytes:number;width:number;height:number}[] = [];
const failures: string[] = [];
await mkdir(out, { recursive: true });
async function image(id: string, label: string, url: string, sourceUrl: string, imageSourceUrl: string, imageYearConfirmed: boolean): Promise<VehicleCatalogImage | undefined> {
  if (!/^[a-z0-9-]{1,160}$/.test(id)) throw new Error('Invalid image id.');
  const original = new URL(url);
  if (original.protocol !== 'https:' || !allowedHosts.has(original.hostname)) throw new Error('Unreviewed image host.');
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(25000), redirect: 'error' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const type = response.headers.get('content-type')?.split(';')[0];
    if (!['image/webp','image/jpeg','image/png'].includes(type || '')) throw new Error('Raster MIME required.');
    if (Number(response.headers.get('content-length')) > 12_000_000) throw new Error('Image too large.');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 12_000_000) throw new Error('Image too large.');
    const extension = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
    const signature = extension === 'webp' ? bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP' : extension === 'png' ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if (!signature) throw new Error('Invalid raster signature.');
    const decoded = await loadImage(bytes);
    if (!decoded.width || !decoded.height) throw new Error('Invalid image dimensions.');
    const filename = `${id}.${extension}`, src = `/assets/vehicles/catalog/${filename}`;
    await writeFile(resolve(out, filename), bytes);
    assetRecords.push({id,path:src,url,source:sourceUrl,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,width:decoded.width,height:decoded.height});
    return {id,label,src,sourceUrl,imageSourceUrl,imageYearConfirmed};
  } catch (error) { failures.push(`${id}: ${error instanceof Error ? error.message : 'Fetch failed'}`); return undefined; }
}
const models: VehicleCatalogModel[] = [];
for (const modelId of expected) {
  const model = raw.find(row => row.modelId === modelId)!;
  if (model.status === 'unconfirmed' && model.versions.length) throw new Error('Unconfirmed model cannot include claimed 2027 versions.');
  const notes = model.status === 'confirmed'
    ? ['Versões ativas no configurador brasileiro na data da consulta. Cores e opcionais não equivalem a versões adicionais.']
    : [model.modelId === 'fiat-argo-x' ? 'Modelo oficialmente anunciado. As versões comerciais e o ano-modelo 2027 ainda não foram confirmados nas fontes consultadas.' : 'As fontes oficiais consultadas apresentam a linha 2026. A gama 2027 não foi confirmada nesta consulta.'];
  const versions = await Promise.all(model.versions.map(async version => {
    const id = `${model.modelId}-2027-${version.key.toLowerCase().replace(/[^a-z0-9-]/g,'-')}`;
    const sourceUrl = version.sourceUrl.includes('mvs-service.') && model.modelId.startsWith('jeep-') ? `https://www.jeep.com.br/${model.modelId.slice(5)}/monte.html?mvs=${version.key.toUpperCase()}&year=2027` : version.sourceUrl;
    const imageLabel = version.label.toLowerCase().includes(model.modelId.split('-').slice(1).join(' ')) ? version.label : `${model.modelLabel} ${version.label}`;
    // A successful decode of the reviewed, version-specific official DAM /2027/ asset confirms its image year.
    const yearConfirmed = version.imageYearConfirmed || !!version.imageUrl && new URL(version.imageUrl).pathname.includes('/2027/');
    return {id,label:version.label,modelYear:2027 as const,sourceUrl,...(version.imageUrl ? { image: await image(id,imageLabel,version.imageUrl,sourceUrl,version.imageSourceUrl||version.imageUrl,yearConfirmed) } : {})};
  }));
  const previewImage = model.previewImageUrl ? await image(`${model.modelId}-official-preview`,`${model.modelLabel} — prévia oficial do modelo`,model.previewImageUrl,model.previewSourceUrl||model.sourceUrls[0],model.previewSourceUrl||model.sourceUrls[0],false) : undefined;
  for(const edition of model.specialEditions || []) notes.push(`${edition.label}: série anunciada, com ano-modelo 2027 ainda não confirmado nesta consulta.`);
  const sourceUrls = [...new Set([...model.sourceUrls.filter(url=>!url.includes('mvs-service.')), ...(model.specialEditions||[]).map(edition=>edition.sourceUrl)])];
  models.push({modelId:model.modelId,modelLabel:model.modelLabel,status:model.status,checkedAt:model.checkedAt,sourceUrls,notes,versions,...(previewImage?{previewImage}:{})});
}
await writeFile(resolve(root,'shared/vehicle-catalog-data.json'), JSON.stringify(models,null,2)+'\n');
assetRecords.sort((a,b)=>a.id.localeCompare(b.id));
await writeFile(resolve(out,'provenance.json'),JSON.stringify({checkedAt:'2026-10-06',purpose:'Assets incorporados ao projeto solicitado; não há fetch de imagens externas pelo navegador.',assets:assetRecords,failures},null,2)+'\n');
await writeFile(resolve(out,'README.md'),`# Imagens do catálogo brasileiro 2027\n\nConsulta de 06/10/2026. ${models.reduce((n,m)=>n+m.versions.length,0)} versões confirmadas; ${assetRecords.length} imagens incorporadas ao pacote. Fotografias/renderizações oficiais da marca, sem geração por IA nesta extensão.\n\nURLs originais, fontes, hashes, dimensões e pendências: [provenance.json](provenance.json). Dados e IDs: [vehicle-catalog-data.json](../../../../../shared/vehicle-catalog-data.json). Pesquisa: [FIAT](../../../../../docs/research/FIAT-2027.md), [Jeep](../../../../../docs/research/JEEP-2027.md).\n\nArquivos locais são servidos pelo App em /assets/vehicles/catalog/. Imagem ausente não autoriza atribuir uma foto de outra versão. Ano não confirmado é indicado. Versões/cores não representam disponibilidade ou preços em tempo real. Redistribuição corporativa requer avaliação do responsável pelo produto; não é presumida licença irrestrita.\n\n${failures.length?'Pendências de download:\n\n'+failures.map(f=>'- '+f).join('\n'):'Downloads concluídos com validação de MIME, assinatura raster e decodificação.'}\n`);
console.log(JSON.stringify({models:models.length,versions:models.reduce((n,m)=>n+m.versions.length,0),images:assetRecords.length,failures},null,2));
