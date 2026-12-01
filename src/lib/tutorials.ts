import { z } from 'zod';
const asset=z.string().regex(/^[0-9a-f-]{36}\.(mp4|png|jpg|webp)$/);
const moduleSchema=z.object({id:z.uuid(),title:z.string().min(1).max(160),order:z.number().int().min(0).max(10000),published:z.boolean(),cover:z.union([asset,z.literal('')])});
export const tutorialCatalogSchema=z.object({modules:z.array(moduleSchema).max(100),videos:z.array(moduleSchema.extend({moduleId:z.uuid(),file:asset})).max(1000)});
export type TutorialCatalog=z.infer<typeof tutorialCatalogSchema>;
export const tutorialOrigin='https://motionmro.com.br/render';
export function tutorialAsset(file:string){return `${tutorialOrigin}/tutorials/${file}`;}
