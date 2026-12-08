import { z } from 'zod';
const asset=z.string().regex(/^[0-9a-f-]{36}\.(mp4|png|jpg|webp)$/);
const moduleSchema=z.object({id:z.uuid(),title:z.string().min(1).max(160),order:z.number().int().min(0).max(10000),published:z.boolean(),cover:z.union([asset,z.literal('')])});
const introSchema=z.object({title:z.string().min(1).max(160),description:z.string().max(600),file:asset,cover:z.union([asset,z.literal('')]),published:z.boolean()});
// streams: conversion state of each MP4 into the multi-quality version (absent on servers not yet updated).
const streamSchema=z.object({state:z.enum(['queued','processing','ready','failed']),progress:z.number()});
export const tutorialCatalogSchema=z.object({modules:z.array(moduleSchema).max(100),videos:z.array(moduleSchema.extend({moduleId:z.uuid(),file:asset})).max(1000),intro:introSchema.nullable().optional(),streams:z.record(z.string(),streamSchema).optional()});
export type TutorialIntro=z.infer<typeof introSchema>;
export type TutorialCatalog=z.infer<typeof tutorialCatalogSchema>;
export const tutorialOrigin='https://motionmro.com.br/render';
export function tutorialAsset(file:string){return `${tutorialOrigin}/tutorials/${file}`;}
/** Multi-quality playlist of a video; only usable once its stream state is `ready`. */
export function tutorialStream(file:string){return `${tutorialOrigin}/tutorials/hls/${file.slice(0,36)}/master.m3u8`;}
export function streamReady(catalog:Pick<TutorialCatalog,'streams'>|undefined,file:string){return catalog?.streams?.[file]?.state==='ready';}
