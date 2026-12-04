import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { describe,expect,it } from 'vitest';
import { PlanCoverEditor,uploadedImageKind,preparePlanImage } from '../../web/plan-cover';
import { VehicleThumb } from '../../web/ui';
import { planCoverSource, VEHICLE_PRESETS, VEHICLE_PRESET_IDS } from '../../shared/vehicle-images';

const expectedVehicles = [
 ['fiat-argo','FIAT Argo'], ['fiat-argo-x','FIAT Novo Argo X — conceito'], ['fiat-cronos','FIAT Cronos'],
 ['fiat-toro','FIAT Toro'], ['fiat-mobi','FIAT Mobi'], ['fiat-fiorino','FIAT Fiorino'], ['fiat-strada','FIAT Strada'],
 ['jeep-compass','Jeep Compass'], ['jeep-renegade','Jeep Renegade'], ['jeep-avenger','Jeep Avenger'], ['jeep-commander','Jeep Commander'],
];
describe('Imagem do plano na interface',()=>{
 it('leitor recebe prévia sem controles de upload ou alteração',()=>{const html=renderToStaticMarkup(createElement(PlanCoverEditor,{editable:false,value:{kind:'preset',presetId:'fiat-argo'},onChange:()=>{throw new Error('não alterar');}}));expect(html).toContain('/assets/vehicles/fiat-argo.png');expect(html).not.toContain('type="file"');expect(html).not.toContain('<button');});
 it('editor apresenta os onze veículos solicitados, seleção atual, upload e restauração',()=>{const html=renderToStaticMarkup(createElement(PlanCoverEditor,{editable:true,value:{kind:'preset',presetId:'jeep-renegade'},onChange:()=>{}}));expect(VEHICLE_PRESET_IDS).toEqual(expectedVehicles.map(([id])=>id));expect(VEHICLE_PRESETS.map(({id,label})=>[id,label])).toEqual(expectedVehicles);expect(html.match(/class="plan-cover-option"/g)).toHaveLength(11);for(const [id,label] of expectedVehicles){expect(html).toContain(label);expect(html).toContain(`/assets/vehicles/${id}.png`);}expect(html).toContain('aria-pressed="true"');expect(html).toContain('accept="image/png,image/jpeg"');expect(html).toContain('Restaurar imagem padrão');});
 it('pacote contém PNG válido para cada veículo apresentado na galeria',async()=>{for(const [id] of expectedVehicles){const bytes=await readFile(new URL(`../../web/public/assets/vehicles/${id}.png`,import.meta.url));expect([...bytes.subarray(0,8)]).toEqual([137,80,78,71,13,10,26,10]);expect(bytes.toString('ascii',12,16)).toBe('IHDR');expect(bytes.readUInt32BE(16)).toBeGreaterThan(0);expect(bytes.readUInt32BE(20)).toBeGreaterThan(0);}});
 it('thumb adota imagem explícita e mantém hero para plano legado',()=>{expect(renderToStaticMarkup(createElement(VehicleThumb,{image:{kind:'preset',presetId:'fiat-toro'},small:true}))).toContain('/assets/vehicles/fiat-toro.png');expect(renderToStaticMarkup(createElement(VehicleThumb,{}))).toContain('/assets/hero.png');expect(planCoverSource({kind:'preset',presetId:'outro'} as any)).toBeUndefined();});
 it('verifica assinatura raster antes de decodificar no navegador',()=>{expect(uploadedImageKind(new Uint8Array([137,80,78,71,13,10,26,10]))).toBe('png');expect(uploadedImageKind(new Uint8Array([255,216,255,0]))).toBe('jpeg');expect(uploadedImageKind(new TextEncoder().encode('<svg/>'))).toBeUndefined();});
 it('SVG e MIME adulterado não chegam ao canvas',async()=>{await expect(preparePlanImage(new File(['<svg/>'],'x.svg',{type:'image/svg+xml'}))).rejects.toThrow();await expect(preparePlanImage(new File(['<svg/>'],'x.png',{type:'image/png'}))).rejects.toThrow();});
});
