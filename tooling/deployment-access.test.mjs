import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareDeploymentAccess} from './deployment-access.mjs';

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
