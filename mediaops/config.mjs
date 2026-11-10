import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const storage = resolve(process.env.MEDIAOPS_STORAGE || root + 'storage');
export const platforms = ['YouTube', 'Instagram', 'Facebook', 'TikTok', 'Shopee'];
export const zone = 'America/Sao_Paulo';
export const seeds = [
  {id:'acheiumimo', name:'Acheiumimo', profile:'produto', accent:'#f393bb', goal:3, voice:'Maria', cta:'Confira a variante antes de comprar.'},
  {id:'corte-politico', name:'Corte Político', profile:'notícia', accent:'#74b9ff', goal:3, voice:'Daniel', cta:'Consulte a fonte completa.'},
];
