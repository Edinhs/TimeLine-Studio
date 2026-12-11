import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { PLAN_IMAGE_MAX_BYTES, VEHICLE_PRESETS, planCoverSource, type PlanCoverImage } from '../shared/vehicle-images';
import { VEHICLE_CATALOG, vehicleCatalogImage, type VehicleCatalogImage, type VehicleCatalogModel } from '../shared/vehicle-catalog';
import { t } from './i18n';
import { ErrorBox } from './ui';
import './plan-cover.css';

export function uploadedImageKind(bytes: Uint8Array): 'png' | 'jpeg' | undefined {
  if ([137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value)) return 'png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg';
  return undefined;
}
/** User-selected raster only. Normalize to a bounded local JPEG before adding to the draft. */
export async function preparePlanImage(file: File): Promise<PlanCoverImage> {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 8_000_000 || !file.size) throw new Error(t('Escolha uma imagem PNG ou JPEG de até 8 MB.'));
  const bytes = new Uint8Array(await file.arrayBuffer()), kind = uploadedImageKind(bytes);
  if (!kind || file.type !== `image/${kind}`) throw new Error(t('O conteúdo do arquivo deve ser uma imagem PNG ou JPEG válida.'));
  const image = await createImageBitmap(file);
  try {
    if (!image.width || !image.height) throw new Error(t('A imagem não possui dimensões válidas.'));
    const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');canvas.width = Math.max(1, Math.round(image.width * scale));canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');if (!context) throw new Error(t('Não foi possível preparar a imagem neste navegador.'));
    context.fillStyle = '#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
    for (const quality of [.88, .75, .6, .45]) {
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= 600_000 && Math.floor(data.split(',')[1].length * .75) <= PLAN_IMAGE_MAX_BYTES) return { kind: 'upload', data, name: file.name.trim().slice(0,250) || 'Imagem do plano' };
    }
    throw new Error(t('A imagem continua muito grande. Escolha um arquivo menor.'));
  } finally { image.close(); }
}

function CatalogImageEvidence({ image }: { image: VehicleCatalogImage }) {
  return <div className="plan-cover-image-evidence"><span>{t(image.imageYearConfirmed ? 'Imagem da linha 2027' : 'Imagem com ano não confirmado')}</span><a href={image.sourceUrl} target="_blank" rel="noopener noreferrer">{t('Fonte oficial')}</a><a href={image.imageSourceUrl} target="_blank" rel="noopener noreferrer">{t('Origem da foto')}</a></div>;
}

export function VehicleCatalogGallery({ model, value, onSelect }: { model: VehicleCatalogModel; value?: PlanCoverImage; onSelect: (image: PlanCoverImage) => void }) {
  const versions = model.versions.map(version => ({ key: version.id, label: version.label, image: version.image, year: version.modelYear }));
  const options = model.previewImage ? [...versions, { key: model.previewImage.id, label: model.previewImage.label, image: model.previewImage, year: undefined }] : versions;
  const current = value?.kind === 'catalog' ? options.find(option => option.image?.id === value.imageId)?.key ?? '' : '';
  return <div className="plan-cover-catalog">
    <label className="plan-cover-model-filter">{t('Versões do modelo')}
      <select value={current} disabled={!options.some(option => option.image)} onChange={event => {
        const image = options.find(option => option.key === event.target.value)?.image;
        if (image) onSelect({ kind: 'catalog', imageId: image.id });
      }}>
        <option value="" disabled>{t('Escolher versão')}</option>
        {options.map(option => <option key={option.key} value={option.key} disabled={!option.image}>
          {option.label}{option.year ? ` · ${t('Ano-modelo {0}', [option.year])}` : ''}{!option.image ? ` · ${t('Imagem pendente')}` : ''}
        </option>)}
      </select>
    </label>
    <details className="plan-cover-catalog-details">
      <summary>{t(model.status==='confirmed'?'Versões 2027 confirmadas':'Versões 2027 ainda não confirmadas')}</summary>
      <small>{t('Consulta em {0}', [model.checkedAt])}</small>
      {model.versions.length === 0 && <p>{t('Nenhuma versão 2027 confirmada nas fontes consultadas.')}</p>}
      {model.previewImage && <p>{t('Prévia do modelo anunciado; não confirma uma versão 2027.')}</p>}
      {model.notes.length > 0 && <ul className="plan-cover-catalog-notes">{model.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
      <div className="plan-cover-catalog-sources">{model.sourceUrls.map((url, index) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">{t('Fonte oficial')} {model.sourceUrls.length > 1 ? index + 1 : ''}</a>)}</div>
    </details>
  </div>;
}

export interface PlanCoverEditorProps { value?: PlanCoverImage; editable: boolean; onChange: (image?: PlanCoverImage) => void; context?: 'plan'|'program'; mode?: 'editor'|'creation'; onBusyChange?: (busy: boolean) => void }

export function CreationCoverPicker({ value, context, disabled, onChange, onBusyChange }: { value?: PlanCoverImage; context: 'plan'|'program'; disabled: boolean; onChange: (image?: PlanCoverImage) => void; onBusyChange: (busy: boolean) => void }) {
  const preparing = useRef(false);
  const source = planCoverSource(value);
  return <details className="creation-cover-picker"><summary onClick={event=>{if(disabled||preparing.current)event.preventDefault();}}>{source&&<img src={source} alt=""/>}<span>{t(context==='plan'?'Imagem do plano':'Imagem do programa')}<small>{t(value?'Imagem selecionada':'Opcional · escolher imagem')}</small></span></summary><PlanCoverEditor value={value} editable={!disabled} context={context} mode="creation" onChange={onChange} onBusyChange={busy=>{preparing.current=busy;onBusyChange(busy);}}/></details>;
}

export function PlanCoverEditor({ value, editable, onChange, context='plan', mode='editor', onBusyChange }: PlanCoverEditorProps) {
  const [error,setError] = useState(''), [busy,setBusy] = useState(false);
  const [gallery,setGallery] = useState<'catalog'|'illustrations'>(()=>value?.kind==='preset'||!VEHICLE_CATALOG.length?'illustrations':'catalog');
  const [modelId,setModelId] = useState<string>(()=>(value?.kind==='catalog'?VEHICLE_CATALOG.find(model=>model.previewImage?.id===value.imageId||model.versions.some(version=>version.image?.id===value.imageId))?.modelId:undefined) ?? VEHICLE_CATALOG[0]?.modelId ?? '');
  const [catalogPending, setCatalogPending] = useState(false);
  const request = useRef(0), canEdit = useRef(editable), alive = useRef(true), busyListener = useRef(onBusyChange);canEdit.current = editable;busyListener.current=onBusyChange;
  const changeBusy = (value: boolean) => { setBusy(value);busyListener.current?.(value); };
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;request.current++;busyListener.current?.(false);};},[]);
  useEffect(()=>{if(!editable){request.current++;changeBusy(false);}},[editable]);
  const select = (image?: PlanCoverImage) => { if(!editable)return;request.current++;changeBusy(false);setError('');setCatalogPending(false);onChange(image); };
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];event.target.value='';if(!file||!editable)return;
    const token=++request.current;changeBusy(true);setError('');
    try { const image=await preparePlanImage(file);if(alive.current&&canEdit.current&&token===request.current){setCatalogPending(false);onChange(image);} }
    catch(cause) { if(alive.current&&token===request.current)setError(cause instanceof Error?cause.message:t('Não foi possível ler a imagem.')); }
    finally { if(alive.current&&token===request.current)changeBusy(false); }
  };
  const catalogImage=value?.kind==='catalog'?vehicleCatalogImage(value.imageId):undefined, model=VEHICLE_CATALOG.find(row=>row.modelId===modelId);
  const source=planCoverSource(value), label=value?.kind==='preset'?VEHICLE_PRESETS.find(row=>row.id===value.presetId)?.label:value?.kind==='upload'?value.name:catalogImage?.label||t('Imagem padrão');
  return <div className="plan-cover-editor">
    {editable && catalogPending ? <p className="plan-cover-no-preview">{t('Nenhuma imagem disponível para este modelo.')}</p> :
      <figure className="plan-cover-preview"><img src={source||'/assets/hero.png'} alt={t(context==='plan'?'Prévia da imagem do plano':'Prévia da imagem do programa')}/><figcaption>{label}{catalogImage&&<CatalogImageEvidence image={catalogImage}/>}</figcaption></figure>}
    {!editable&&value?.kind==='preset'&&<p>{t('Ilustrações geradas para identificação visual; não representam fotos oficiais nem especificações dos veículos.')}</p>}
    {editable&&<><div className="plan-cover-gallery-tabs" role="group" aria-label={t('Origem da imagem')}>{VEHICLE_CATALOG.length>0&&<button type="button" aria-pressed={gallery==='catalog'} onClick={()=>setGallery('catalog')}>{t('Catálogo 2027')}</button>}<button type="button" aria-pressed={gallery==='illustrations'} onClick={()=>{setGallery('illustrations');setCatalogPending(false);}}>{t('Ilustrações')}</button></div>
      {gallery === 'catalog' ? <>
        <label className="plan-cover-model-filter">{t('Modelo do veículo')}
          <select value={modelId} onChange={event => {
            const next = VEHICLE_CATALOG.find(row => row.modelId === event.target.value);
            if (!next) return;
            setModelId(next.modelId);
            const image = next.versions.find(version => version.image)?.image ?? next.previewImage;
            if (image) select({ kind: 'catalog', imageId: image.id });
            else { request.current++; changeBusy(false); setCatalogPending(true); }
          }}>{VEHICLE_CATALOG.map(row => <option key={row.modelId} value={row.modelId}>{row.modelLabel}</option>)}</select>
        </label>
        {model ? <VehicleCatalogGallery model={model} value={value} onSelect={select}/> : <p>{t('Catálogo em preparação.')}</p>}
      </> : <>
        <label className="plan-cover-model-filter">{t('Escolher veículo')}
          <select value={value?.kind === 'preset' ? value.presetId : ''} onChange={event => {
            const preset = VEHICLE_PRESETS.find(row => row.id === event.target.value);
            if (preset) select({ kind: 'preset', presetId: preset.id });
          }}>
            <option value="" disabled>{t('Escolher veículo')}</option>
            {VEHICLE_PRESETS.map(preset => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
          </select>
        </label>
        <p>{t('Ilustrações geradas para identificação visual; não representam fotos oficiais nem especificações dos veículos.')}</p>
      </>}
      <label className="plan-cover-upload">{t('Enviar PNG ou JPEG')}<input type="file" accept="image/png,image/jpeg" aria-label={t(context==='plan'?'Enviar imagem do plano':'Enviar imagem do programa')} disabled={busy} onChange={upload}/></label><small>{t(mode==='creation'?'Até 8 MB na seleção. A imagem é reduzida para até 1200 px e 450 KB; transparência fica branca. Será registrada ao confirmar a criação.':'Até 8 MB na seleção. A imagem é reduzida para até 1200 px e 450 KB; transparência fica branca. Salve as alterações do plano para registrar.')}</small>
      {value&&<button type="button" className="small-button" onClick={()=>select()}>{t('Restaurar imagem padrão')}</button>}
      {busy&&<p role="status">{t('Preparando imagem…')}</p>}</>}
    <ErrorBox error={error}/></div>;
}
