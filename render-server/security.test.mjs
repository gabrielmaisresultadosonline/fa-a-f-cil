import { test } from "node:test";
import assert from "node:assert/strict";
import { assertOwner,retentionExpired,assertDesktopLicense } from "./security.mjs";
test("um cliente não pode acessar um render de outro",()=>{assert.throws(()=>assertOwner("cliente-a",{id:"cliente-b"}));assert.doesNotThrow(()=>assertOwner("cliente-a",{id:"cliente-a"}));});
test("renders antigos sem proprietário não ficam públicos",()=>assert.throws(()=>assertOwner(undefined,{id:"cliente-a"})));
test("MP4 expira exatamente após dois dias, não antes",()=>{const job={status:"concluido",fim:1000};assert.equal(retentionExpired(job,172800999),false);assert.equal(retentionExpired(job,172801000),true);});
test("retenção não remove renderizações em andamento",()=>assert.equal(retentionExpired({status:"renderizando",fim:0},999999999),false));
test("render local recusa acesso quando a licença central está bloqueada",async()=>{
  const mode=process.env.MRO_DEPLOYMENT_MODE,key=process.env.MRO_DESKTOP_BRIDGE_KEY,fetchOriginal=globalThis.fetch;
  process.env.MRO_DEPLOYMENT_MODE="desktop";process.env.MRO_DESKTOP_BRIDGE_KEY="test-only-machine-key";
  globalThis.fetch=async(url,init)=>{assert.equal(url,"http://127.0.0.1:4410/license");assert.equal(JSON.parse(init.body).userId,"cliente-a");return new Response('{}',{status:403});};
  try{await assert.rejects(()=>assertDesktopLicense("cliente-a"),/Acesso local não confirmado/);}finally{globalThis.fetch=fetchOriginal;if(mode===undefined)delete process.env.MRO_DEPLOYMENT_MODE;else process.env.MRO_DEPLOYMENT_MODE=mode;if(key===undefined)delete process.env.MRO_DESKTOP_BRIDGE_KEY;else process.env.MRO_DESKTOP_BRIDGE_KEY=key;}
});