// Companion to an active 200-client run. Reuses host identities, opens NO sockets.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {validateTarget,summarize,primaryHealthy} from './staging-load-support.mjs';

const ref=process.env.STAGING_SUPABASE_PROJECT_REF;
validateTarget({ref,project:process.env.VERCEL_PROJECT_ID,target:process.env.STAGING_DEPLOYMENT_URL});
assert.equal(process.env.MANCH_STAGING_LOAD,'10x20');
const root='.superpowers/staging-load',manifestPath=`${root}/manifest.private.json`;
const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
assert.equal(manifest.ref,ref);assert.equal(manifest.gigs.length,10);assert.equal(manifest.users.length,200);
const anon=process.env.STAGING_SUPABASE_ANON_KEY;
assert.equal(JSON.parse(Buffer.from(anon?.split('.')[1]||'','base64url').toString()).ref,ref);
const report={run:manifest.run,startedAt:new Date().toISOString(),method:'10 existing hosts publish control RPCs without additional Realtime sockets; active primary harness tracks 200 subscribers and loss canaries.',requestedIntervalMs:1000,maximumDurationMs:90000,rpcErrors:[],stopReason:null};
const clients=[],latencies=[];
const snapshot=()=>JSON.parse(fs.readFileSync(`${root}/report.json`,'utf8'));
const save=()=>fs.writeFileSync(`${root}/scroll-stress.json`,JSON.stringify(report,null,2));
const healthy=()=>fs.existsSync(manifestPath)&&primaryHealthy(snapshot(),manifest.run);
try{
 assert(healthy(),'Primary 200-client benchmark must be active');
 for(let i=0;i<10;i++){
  assert(healthy(),'Primary stopped during publisher setup');
  const user=manifest.users.find(u=>u.email===`load-${manifest.run}-${i}-0@test.invalid`);assert(user,'Synthetic host identity missing');
  const client=createClient(`https://${ref}.supabase.co`,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(15000),redirect:'error'})}});
  const {data,error}=await client.auth.signInWithPassword({email:user.email,password:user.password});assert(!error,`Host login failed: ${error?.status}`);assert.equal(data.user.id,user.id);
  assert.equal(client.getChannels().length,0);assert.equal(client.realtime.isConnected(),false,'Companion must not consume connection headroom');
  clients.push({client,user,gig:manifest.gigs[i]});
  await sleep(2200);
 }
 report.publishStartedAt=new Date().toISOString();const start=performance.now();save();
 while(performance.now()-start<90000){
  if(!healthy()){report.stopReason='Primary benchmark reported failure, disconnect, or cleanup';break;}
  const cycle=performance.now();
  const results=await Promise.allSettled(clients.map(async({client,user,gig})=>{
   const t=performance.now();
   const {error}=await client.rpc('broadcast_gig_control',{p_gig_id:gig,p_message:{type:'SCROLL_SYNC',position:100,percentage:.2,timestamp:Date.now(),messageId:randomUUID(),senderId:user.id}});
   if(error)throw new Error(`RPC ${error.code}: ${error.message}`);latencies.push(performance.now()-t);
  }));
  for(const r of results)if(r.status==='rejected')report.rpcErrors.push(r.reason.message);
  report.rpc=summarize(latencies);save();
  if(report.rpcErrors.length){report.stopReason='RPC failure';process.exitCode=1;break;}
  await sleep(Math.max(0,1000-(performance.now()-cycle)));
 }
 report.durationMs=performance.now()-start;
}catch(e){report.stopReason=e.message;process.exitCode=1;}
finally{
 for(const {client} of clients){await client.removeAllChannels();client.realtime.disconnect();client.auth.stopAutoRefresh();}
 report.finishedAt=new Date().toISOString();report.rpc=summarize(latencies);save();console.log(JSON.stringify(report));
}
