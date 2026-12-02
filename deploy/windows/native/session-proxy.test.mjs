import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authClaims, isRefreshRequest, proxyFailure, singleFlight } from './session-proxy.mjs';
import { signJwt, verifyJwt } from './common.mjs';
test('expired access bearer does not block valid-key refresh; ordinary user requests still reject it', () => {
  const key='fixture', expired=signJwt({role:'authenticated',sub:'owner',exp:1},key), anon=signJwt({role:'anon',exp:Math.floor(Date.now()/1000)+600},key);
  const verify=token=>verifyJwt(token,key);
  assert.equal(isRefreshRequest('/auth/v1/token','POST','refresh_token'),true);
  assert.equal(authClaims(expired,anon,verify,true).role,'anon');
  assert.equal(authClaims(expired,anon,verify,false),null);
  assert.equal(authClaims(expired,'invalid',verify,true),null);
});
test('connection failure is 503, not an account/plan denial; secret-bearing causes never enter diagnostics',()=>{
  assert.deepEqual(proxyFailure(Object.assign(new Error('fetch failed'),{cause:{code:'ECONNREFUSED',message:'Bearer private-token'}})),{status:503,message:'Um serviço local não respondeu. Abra Logs para identificar o serviço e tente novamente sem reenviar o original.',code:'ECONNREFUSED'});
  assert.equal(proxyFailure(new Error('Sua assinatura foi pausada.')).status,403);
  assert.equal(proxyFailure(Object.assign(new Error('expired'),{status:401})).status,401);
});
test('concurrent license checks share only pending work and recheck after completion',async()=>{
  const coalesce=singleFlight();let calls=0,resolve;
  const operation=()=>{calls++;return new Promise(r=>{resolve=r;});};
  const first=coalesce('owner',operation),second=coalesce('owner',operation);
  await Promise.resolve();assert.equal(calls,1);resolve({allowed:true});assert.deepEqual(await Promise.all([first,second]),[{allowed:true},{allowed:true}]);
  const next=coalesce('owner',async()=>{calls++;throw new Error('paused');});await assert.rejects(next,/paused/);assert.equal(calls,2);
});
