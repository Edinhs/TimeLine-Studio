import type { ActivityIconKind } from './types';

// Closed vector paths in a 24 × 24 view box; no font or remote-image dependency.
export const ICON_PATHS:Record<ActivityIconKind,string>={
 snowflake:'M11 1 L13 1 L13 5 L16 3 L17 5 L13 8 L13 10 L15 9 L16 5 L18 6 L17 9 L21 7 L22 9 L18 11 L21 12 L20 14 L16 12 L14 13 L16 15 L20 15 L20 17 L17 17 L20 20 L18 22 L15 18 L14 21 L12 20 L13 16 L12 14 L11 16 L12 20 L10 21 L9 18 L6 22 L4 20 L7 17 L4 17 L4 15 L8 15 L10 13 L8 12 L4 14 L3 12 L6 11 L2 9 L3 7 L7 9 L6 6 L8 5 L9 9 L11 10 L11 8 L7 5 L8 3 L11 5 Z',
 star:'M12 1 L15 8 L23 9 L17 14 L19 22 L12 18 L5 22 L7 14 L1 9 L9 8 Z',
 plane:'M11 1 L13 1 L14 9 L23 14 L23 16 L14 13 L14 19 L17 21 L17 23 L12 21 L7 23 L7 21 L10 19 L10 13 L1 16 L1 14 L10 9 Z',
 ship:'M2 14 L6 14 L6 9 L8 9 L8 5 L10 5 L10 9 L12 9 L12 4 L14 4 L14 9 L18 9 L18 13 L22 12 L19 20 L6 20 Z M2 22 L6 21 L10 22 L14 21 L18 22 L22 21 L22 23 L18 24 L14 23 L10 24 L6 23 L2 24 Z',
 upload:'M10 2 L14 2 L14 12 L18 12 L12 19 L6 12 L10 12 Z M2 18 L5 18 L5 21 L19 21 L19 18 L22 18 L22 24 L2 24 Z',
 pin:'M12 1 L17 2 L20 6 L20 11 L17 16 L12 23 L7 16 L4 11 L4 6 L7 2 Z M12 5 L9 6 L8 9 L9 12 L12 13 L15 12 L16 9 L15 6 Z',
 arrow:'M2 7 L12 7 L12 2 L23 12 L12 22 L12 17 L2 17 Z',
};
export const ICON_OPTIONS:{kind:ActivityIconKind;label:string;color:string}[]=[
 {kind:'snowflake',label:'Floco de neve',color:'#249BC0'},
 {kind:'star',label:'Estrela',color:'#F4B400'},
 {kind:'plane',label:'Avião',color:'#28364A'},
 {kind:'ship',label:'Navio',color:'#28364A'},
 {kind:'upload',label:'Upload',color:'#28364A'},
 {kind:'pin',label:'Localização e semana',color:'#289DB7'},
 {kind:'arrow',label:'Seta para a direita',color:'#243782'},
];
