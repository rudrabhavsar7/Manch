import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTarget,summarize,DeliveryTracker,primaryHealthy} from './staging-load-support.mjs';
import {spawnSync} from 'node:child_process';

const config={ref:'jptintgbtccevxbczfud',project:'prj_es3uCLPZdbVSuY2scmBC3N0euhHh',target:'https://manch-staging-3rh6vhmp5-rudra-bhavsars-projects.vercel.app'};
test('target guard refuses production, lookalikes, credentials and redirects',()=>{
 assert.doesNotThrow(()=>validateTarget(config));
 for(const patch of [{ref:'uedphvuuunnaeaopadfz'},{project:'production'},{target:'https://manch-live.vercel.app'},{target:config.target+'.evil.test'},{target:'https://user:password@manch-staging.vercel.app'},{target:'http://manch-staging.vercel.app'},{target:'https://manch-staging.vercel.app:8443'}]) assert.throws(()=>validateTarget({...config,...patch}));
});
test('companion publisher rejects production before fixture or credential access',()=>{
 const r=spawnSync(process.execPath,['tooling/staging-scroll-stress.mjs'],{env:{...process.env,STAGING_SUPABASE_PROJECT_REF:config.ref,VERCEL_PROJECT_ID:config.project,STAGING_DEPLOYMENT_URL:'https://manch-live.vercel.app'},encoding:'utf8'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/Unsafe staging destination/);
});
test('companion stops if primary is stale, finished, disconnected or failed',()=>{
 const r={run:'fixture',errors:[],generator:[{at:new Date(100000).toISOString(),connected:200}]};
 assert(primaryHealthy(r,'fixture',110000));
 for(const patch of [{run:'other'},{errors:['loss']},{finishedAt:'done'},{cleanup:{}},{generator:[]},{generator:[{at:new Date(100000).toISOString(),connected:199}]}]) assert(!primaryHealthy({...r,...patch},'fixture',110000));
 assert(!primaryHealthy(r,'fixture',120000));
});
test('percentiles include successful samples; missing delivery remains explicit failure',()=>{
 assert.deepEqual(summarize([4,1,3,2]),{count:4,min:1,p50:2,p95:4,p99:4,max:4});
 assert.equal(summarize([]).p95,null);
 const tracker=new DeliveryTracker();
 tracker.expect('message','gig-a',['a','b'],100);
 tracker.receive('message','gig-a','a',125);
 tracker.receive('message','gig-a','a',130);
 tracker.receive('message','gig-b','b',140);
 assert.equal(tracker.overdue(5000),0);assert.equal(tracker.overdue(5200),1);
 const result=tracker.finish();
 assert.equal(result.expected,2);assert.equal(result.received,1);assert.equal(result.missing,1);
 assert.equal(result.crossGig,1);assert.equal(result.duplicates,1);assert.equal(result.latency.p95,25);
});
