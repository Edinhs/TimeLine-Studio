import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AppState } from '../shared/types.js';
import { emptyState } from './store.js';

export function localInitialState(): AppState {
  const state = emptyState();
  state.users.push({
    id: 'u-owner',
    name: 'Operador local',
    email: 'operador@example.invalid',
    department: 'Ambiente local',
    groups: [],
    c3: true,
    admin: true,
  });
  return state;
}
export function loadKnowledge(state:AppState,root:string){const path=resolve(root,'docs/knowledge/knowledge-index.json');if(!existsSync(path))return;const input=JSON.parse(readFileSync(path,'utf8'));const sources=Array.isArray(input)?input:input.sources??input.documents??[];for(const entry of sources){for(const section of entry.sections??[]){const id=`kb-${entry.id}-${section.id}`;const item:AppState['knowledge'][number]={id,title:section.title??entry.title,text:section.text,source:entry.sourceFile??entry.source??'',section:section.locator??section.id,version:entry.version??'Referencial fornecido',classification:entry.classification??'C2',status:entry.status??'pending_validation'};const index=state.knowledge.findIndex(k=>k.id===id);if(index<0)state.knowledge.push(item);else state.knowledge[index]=item;}}}
