import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareDeploymentAccess} from './deployment-access.mjs';
import http from 'node:http';
import {request} from '@playwright/test';

test('retries one connection reset only for idempotent access setup',async()=>{
 let calls=0;
 const server=http.createServer((req,res)=>{if(++calls===1)req.socket.destroy();else res.end('ready');});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const api=await request.newContext();
 try{
  const context={request:{get:(_url,options)=>api.get(`http://127.0.0.1:${server.address().port}`,options)}};
  await prepareDeploymentAccess(context,new URL('https://manch-staging.vercel.app'),{VERCEL_AUTOMATION_BYPASS_SECRET:'fake-test-key'});
  assert.equal(calls,2);
 }finally{await api.dispose();await new Promise(resolve=>server.close(resolve));}
});

test('network failure never propagates Playwright credential-bearing call logs',async()=>{
 const context={request:{get:async()=>{throw new Error('apiRequestContext.get: read ECONNRESET\nCall log:\n - x-vercel-protection-bypass: fake-sensitive-key');}}};
 await assert.rejects(prepareDeploymentAccess(context,new URL('https://manch-staging.vercel.app'),{VERCEL_AUTOMATION_BYPASS_SECRET:'fake-sensitive-key'}),error=>{
  assert.equal(error.code,'ECONNRESET');assert(!JSON.stringify(error).includes('fake-sensitive-key'));assert(!String(error).includes('Call log'));assert.equal(error.cause,undefined);return true;
 });
});

test('establishes origin cookies without forwarding credentials through redirects',async()=>{
 const origin='https://manch-staging-example-rudra-bhavsars-projects.vercel.app';
 let call;
 const context={request:{get:async(...args)=>{call=args;return {status:()=>307};}}};
 await prepareDeploymentAccess(context,new URL(origin+'/'),{VERCEL_AUTOMATION_BYPASS_SECRET:'test-secret'});
 assert.equal(call[0],origin+'/auth/login');
 assert.equal(call[1].maxRedirects,0);
 assert.deepEqual(call[1].headers,{'x-vercel-protection-bypass':'test-secret','x-vercel-set-bypass-cookie':'true'});
});

test('rejects protection failures and unsafe credential destinations',async()=>{
 const context={request:{get:async()=>({status:()=>401})}};
 await assert.rejects(prepareDeploymentAccess(context,new URL('https://manch-staging.vercel.app'),{VERCEL_AUTOMATION_BYPASS_SECRET:'test-secret'}),/protection/);
 for(const target of ['https://attacker.example','http://manch-staging.vercel.app','https://user@manch-staging.vercel.app']){
  await assert.rejects(prepareDeploymentAccess(context,new URL(target),{VERCEL_AUTOMATION_BYPASS_SECRET:'test-secret'}),/destination/);
 }
});
