import { createServerFn } from '@tanstack/react-start';
import { tutorialCatalogSchema,tutorialOrigin,type TutorialCatalog } from './tutorials';
export const getTutorials=createServerFn({method:'GET'}).handler(async()=>{try{const r=await fetch(`${tutorialOrigin}/tutorials`,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('Indisponível');return {catalog:tutorialCatalogSchema.parse(await r.json()),available:true};}catch{const empty:TutorialCatalog={modules:[],videos:[]};return {catalog:empty,available:false};}});
