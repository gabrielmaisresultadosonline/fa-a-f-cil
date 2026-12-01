import { createServerFn } from '@tanstack/react-start';
import { tutorialCatalogSchema,tutorialOrigin } from './tutorials';
export const getTutorials=createServerFn({method:'GET'}).handler(async()=>{try{const r=await fetch(`${tutorialOrigin}/tutorials`,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('Indisponível');return {catalog:tutorialCatalogSchema.parse(await r.json()),available:true};}catch{return {catalog:{modules:[],videos:[]},available:false};}});
