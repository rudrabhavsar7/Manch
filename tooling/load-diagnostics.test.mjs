import test from 'node:test';
import assert from 'node:assert/strict';
import {instrumentFetch,summarizeSocketError,socketTransportLogger,appendSocketDiagnostic} from './load-diagnostics.mjs';
import {DeliveryTracker} from './staging-load-support.mjs';

test('bounded evidence retains a late failure after routine heartbeat samples fill capacity',()=>{
 const report={socketDiagnostics:[]};
 for(let i=0;i<5000;i++)appendSocketDiagnostic(report,{event:'heartbeat',sequence:i});
 appendSocketDiagnostic(report,{event:'error',reason:'event-limit'});
 assert.equal(report.socketDiagnostics.length,5000);
 assert.equal(report.socketDiagnostics[0].sequence,1);
 assert.equal(report.socketDiagnostics.at(-1).event,'error');
 assert.equal(report.droppedSocketDiagnostics,1);
});

test('extracts native nested socket failure and close codes without arbitrary payloads',()=>{
 const error=new Error('channel error: transport failure',{cause:{error:Object.assign(new Error('Received invalid opcode; private-token'),{code:'UND_ERR_SOCKET'})}});
 assert.deepEqual(summarizeSocketError(error),{causes:[{name:'Error',reason:'transport-failure'},{},{name:'Error',code:'UND_ERR_SOCKET',reason:'invalid-frame'}]});
 assert.deepEqual(summarizeSocketError({code:1006,wasClean:false,reason:'wss://host/?apikey=secret',target:{url:'secret'}}),{causes:[{code:1006,wasClean:false,reason:'unclassified'}]});
});

test('transport logger ignores URL and payload messages; retains classified errors only',()=>{
 const samples=[],logger=socketTransportLogger(s=>samples.push(s));
 logger('transport','connected to wss://host/?apikey=secret');logger('receive','ok realtime:secret',{access_token:'secret'});
 logger('transport','error',{error:Object.assign(new Error('Received network error or non-101 status code. token=secret'),{code:'ECONNRESET'})});
 logger('transport','close',{code:1006,wasClean:false,reason:''});
 assert.equal(samples.length,2);assert.equal(samples[0].causes[1].code,'ECONNRESET');assert.equal(samples[0].causes[1].reason,'network-or-upgrade');
 assert(!JSON.stringify(samples).includes('secret'));
 const cycle={message:'Too many messages per second'};cycle.cause=cycle;
 assert.equal(summarizeSocketError(cycle).causes.length,1);
 assert.equal(summarizeSocketError(cycle).causes[0].reason,'event-limit');
});

test('Playwright network failure diagnostics contain no credential-bearing call log',()=>{
 const error=new Error('apiRequestContext.get: read ECONNRESET\nCall log:\n - x-vercel-protection-bypass: fake-sensitive-key');
 assert.deepEqual(summarizeSocketError(error),{causes:[{name:'Error',reason:'connection-reset'}]});
 assert(!JSON.stringify(summarizeSocketError(error)).includes('fake-sensitive-key'));
});

test('records upstream timing and request IDs without credentials or query data',async()=>{
 let clock=100;const samples=[];
 const implementation=async()=>{clock=240;return new Response('{}',{headers:{'sb-request-id':'request-1','x-kong-upstream-latency':'50','x-kong-proxy-latency':'3','set-cookie':'private'}});};
 const fetch=instrumentFetch(implementation,s=>samples.push(s),()=>clock);
 const response=await fetch('https://jptintgbtccevxbczfud.supabase.co/rest/v1/songs?private=value',{headers:{Authorization:'Bearer private'},body:'secret'});
 assert.equal(await response.text(),'{}');
 assert.deepEqual(samples[0],{path:'/rest/v1/songs',status:200,headerMs:140,upstreamMs:50,proxyMs:3,requestId:'request-1'});
 assert(!JSON.stringify(samples).includes('private'));assert(!JSON.stringify(samples).includes('secret'));
});
test('missing timing is null; error messages containing credentials are not logged',async()=>{
 const samples=[];const fetch=instrumentFetch(async()=>{throw new TypeError('sensitive URL');},s=>samples.push(s));
 await assert.rejects(fetch('https://jptintgbtccevxbczfud.supabase.co/auth/v1/health'),/sensitive/);
 assert.equal(samples[0].failureName,'TypeError');assert(!JSON.stringify(samples).includes('sensitive'));
 const ok=instrumentFetch(async()=>new Response('{}'),s=>samples.push(s));await ok('https://jptintgbtccevxbczfud.supabase.co/auth/v1/health');
 assert.equal(samples[1].upstreamMs,null);
});
test('late deliveries remain failures even after every recipient eventually receives',()=>{
 const tracker=new DeliveryTracker();tracker.expect('id','gig',['a','b'],100);
 tracker.receive('id','gig','a',200);tracker.receive('id','gig','b',6100);
 const result=tracker.finish();assert.equal(result.missing,0);assert.equal(result.late,1);
 assert.equal(tracker.lateCount(),1);
 assert.equal(result.slowest[0].messageId,'id');assert.equal(result.slowest[0].latencyMs,6000);
});
test('input latency includes queue time rather than hiding it in wire latency',()=>{
 const tracker=new DeliveryTracker();tracker.expect('id','gig',['a'],200,0);
 tracker.receive('id','gig','a',400);
 assert.equal(tracker.finish().latency.p95,200);
 assert.equal(tracker.finish().inputToDelivery.p95,400);
});
