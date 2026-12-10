// Hosted staging only. Never import the legacy local seeders here.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import {performance,monitorEventLoopDelay} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {createServerClient} from '@supabase/ssr';
import {chromium,expect} from '@playwright/test';
import {prepareDeploymentAccess} from './deployment-access.mjs';
import {validateTarget,summarize,DeliveryTracker} from './staging-load-support.mjs';
import {instrumentFetch,summarizeSocketError,socketTransportLogger,appendSocketDiagnostic} from './load-diagnostics.mjs';
import {closeFixtureTransports} from './staging-fixture-lifecycle.mjs';

const ref=process.env.STAGING_SUPABASE_PROJECT_REF;
const target=validateTarget({ref,project:process.env.VERCEL_PROJECT_ID,target:process.env.STAGING_DEPLOYMENT_URL});
assert.equal(process.env.MANCH_STAGING_LOAD,'10x20','Explicit 10x20 staging load authorization required');
const url=`https://${ref}.supabase.co`,anon=process.env.STAGING_SUPABASE_ANON_KEY,service=process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY;
assert(anon&&service,'Staging credentials required');
for(const key of [anon,service]){
 const claims=JSON.parse(Buffer.from(key.split('.')[1]||'','base64url').toString());
 assert.equal(claims.ref,ref,'Credential project mismatch');
}
const output=path.resolve('.superpowers/staging-load');fs.mkdirSync(output,{recursive:true});
const publisherSource=fs.readFileSync('src/lib/sync/scroll-publisher.ts','utf8');
const publisherPath=path.join(output,'scroll-publisher-runtime.mjs');
fs.writeFileSync(publisherPath,ts.transpileModule(publisherSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const {ScrollPublisher}=await import(pathToFileURL(publisherPath).href);
const manifestPath=path.join(output,'manifest.private.json');
const cleanupOnly=process.argv.includes('--cleanup');
assert(cleanupOnly||!fs.existsSync(manifestPath),'Existing manifest requires --cleanup before another run');
const manifest=cleanupOnly?JSON.parse(fs.readFileSync(manifestPath,'utf8')):{run:randomUUID(),ref,users:[],songs:[],setlists:[],gigs:[]};
assert.equal(manifest.ref,ref,'Cleanup project mismatch');
const save=()=>fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2));
const admin=createClient(url,service,{global:{fetch:(input,init)=>boundedFetch(input,init)},auth:{persistSession:false,autoRefreshToken:false}});
const checked=(r,label)=>{if(r.error)throw new Error(`${label}: ${r.error.code||r.error.status||''} ${r.error.message}`);return r.data;};
const report={run:manifest.run,startedAt:new Date().toISOString(),target:target.origin,ref,methodology:'200 real password-authenticated users; three private SDK channels each. Actual shared scroll publisher, browser samples replace SDK sockets. No WebRTC mesh emulation.',publisherSourceSha256:createHash('sha256').update(publisherSource).digest('hex'),proposedGates:{joinP95Ms:5000,cloudP95Ms:2000,recoveryMs:15000,deliveryDeadlineMs:5000},stages:[],errors:[],generator:[],requests:[],probes:[],cleanup:null};
report.harnessSourceSha256=createHash('sha256').update(fs.readFileSync(new URL(import.meta.url))).digest('hex');
report.fixtureLifecycleSourceSha256=createHash('sha256').update(fs.readFileSync('tooling/staging-fixture-lifecycle.mjs')).digest('hex');
const writeReport=()=>fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2));
const log=(event,data={})=>{console.log(JSON.stringify({time:new Date().toISOString(),event,...data}));writeReport();};
const people=[],gigs=[],channelEvents=[],authTimes=[],admissionTimes=[],subscribeTimes=[];
report.socketDiagnostics=[];
report.diagnosticsSourceSha256=createHash('sha256').update(fs.readFileSync('tooling/load-diagnostics.mjs')).digest('hex');
function socketSample(gig,participant,sample){
 appendSocketDiagnostic(report,{at:new Date().toISOString(),gig,participant,...sample});
}
const inputTimes=new WeakMap();
let browser,stopping=false,timer,metricsTimer,probeTimer,currentTracker,metricsBusy=false;
function boundedFetch(input,init={}){return fetch(input,{...init,redirect:'error',signal:init.signal?AbortSignal.any([init.signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});}
const measuredFetch=instrumentFetch(boundedFetch,sample=>report.requests.push({...sample,at:new Date().toISOString()}));
async function probe(){
 const start=performance.now();
 try{const r=await boundedFetch(`${url}/auth/v1/health`,{headers:{apikey:anon}});await r.text();report.probes.push({at:new Date().toISOString(),durationMs:performance.now()-start,status:r.status});}
 catch(e){report.probes.push({at:new Date().toISOString(),durationMs:performance.now()-start,failureName:e.name});}
}
const loop=monitorEventLoopDelay({resolution:20});loop.enable();
let cpu=process.cpuUsage(),tick=performance.now();
async function metrics(){
 if(metricsBusy||!process.env.STAGING_METRICS_SECRET_KEY)return;metricsBusy=true;
 try{
  const response=await fetch(`${url}/customer/v1/privileged/metrics`,{headers:{Authorization:`Basic ${Buffer.from('service_role:'+process.env.STAGING_METRICS_SECRET_KEY).toString('base64')}`},signal:AbortSignal.timeout(15000),redirect:'error'});
  if(response.ok)fs.writeFileSync(path.join(output,`metrics-${Date.now()}.private.prom`),await response.text());
  else report.metricsError=`HTTP ${response.status}`;
 }catch(e){report.metricsError=e.name;}finally{metricsBusy=false;}
}
async function cleanup(){
 stopping=true;if(timer)clearInterval(timer);if(metricsTimer)clearInterval(metricsTimer);if(probeTimer)clearInterval(probeTimer);
 for(const gig of gigs)gig.publisher?.close();
 const errors=[];
 async function attempt(label,fn){try{await fn();}catch(e){errors.push({label,...summarizeSocketError(e)});}}
 await attempt('sockets',()=>closeFixtureTransports(people));
 if(browser)await attempt('browser',()=>browser.close());
 for(const [table,ids] of [['gigs',manifest.gigs],['setlists',manifest.setlists],['songs',manifest.songs]]){
  if(ids.length)await attempt(table,async()=>{checked(await admin.from(table).delete().in('id',ids),'Cleanup '+table);});
 }
 for(const u of manifest.users)await attempt('account',async()=>{const r=await admin.auth.admin.deleteUser(u.id);if(r.error?.status!==404)checked(r,'Cleanup account');});
 const residue={};
 for(const [table,ids] of [['gigs',manifest.gigs],['setlists',manifest.setlists],['songs',manifest.songs],['users',manifest.users.map(u=>u.id)]]){
  await attempt('verify '+table,async()=>{residue[table]=ids.length?checked(await admin.from(table).select('id').in('id',ids),'Verify cleanup').length:0;assert.equal(residue[table],0,'Fixture residue');});
 }
 // Verify the Auth records as well as public rows; never list unrelated users.
 for(const u of manifest.users)await attempt('verify auth',async()=>{const r=await admin.auth.admin.getUserById(u.id);assert(!r.data?.user,'Auth fixture residue');assert(!r.error||r.error.status===404,'Auth cleanup verification unavailable');});
 report.cleanup={residue,errors,accounts:manifest.users.length};
 if(!errors.length){
  fs.writeFileSync(path.join(output,`cleaned-${manifest.run}.private.json`),JSON.stringify({...manifest,users:manifest.users.map(({id,email})=>({id,email}))},null,2));
  fs.unlinkSync(manifestPath);
 }
 log('cleanup',report.cleanup);loop.disable();
}
async function account(gigIndex,index){
 const start=performance.now(),email=`load-${manifest.run}-${gigIndex}-${index}@test.invalid`,password=`Load1!${randomUUID()}`;
 const user=checked(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{display_name:`Load ${gigIndex}-${index}`}}),'Create staging account').user;
 manifest.users.push({id:user.id,email,password});save();
 const jar=new Map();
 const client=createServerClient(url,anon,{global:{fetch:measuredFetch},realtime:{logger:socketTransportLogger(sample=>socketSample(gigIndex,index,sample)),heartbeatCallback:(status,latency)=>socketSample(gigIndex,index,{event:'heartbeat',status,...(Number.isFinite(latency)?{latencyMs:latency}:{})})},cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:items=>{for(const c of items)jar.set(c.name,c.value);}},auth:{autoRefreshToken:false,persistSession:false}});
 const loginStart=performance.now();checked(await client.auth.signInWithPassword({email,password}),'Normal password login');authTimes.push(performance.now()-loginStart);
 client.auth.startAutoRefresh();
 const person={id:user.id,client,jar,gigIndex,index,channels:[],statuses:new Map()};people.push(person);
 // Stay below the documented shared-IP token bucket; no forged forwarding headers.
 await sleep(Math.max(0,2200-(performance.now()-start)));
 return person;
}
async function createGig(host,index){
 const songs=checked(await host.client.from('songs').insert([1,2].map(n=>({title:`Load ${manifest.run} ${index} Song ${n}`,owner_id:host.id,key:'C',content:'[Verse]\n'+Array.from({length:60},(_,i)=>`[C]Synthetic chart line ${i}`).join('\n')}))).select(),'Create charts');
 manifest.songs.push(...songs.map(s=>s.id));save();
 const setlist=checked(await host.client.from('setlists').insert({name:`Load ${manifest.run} ${index}`,owner_id:host.id,privacy:'private'}).select().single(),'Create setlist');manifest.setlists.push(setlist.id);save();
 checked(await host.client.from('setlist_songs').insert(songs.map((s,i)=>({setlist_id:setlist.id,song_id:s.id,position:i}))),'Queue songs');
 const row=checked(await host.client.from('gigs').insert({name:`Load ${manifest.run} ${index}`,admin_id:host.id,setlist_id:setlist.id,pin:'0000',status:'live'}).select().single(),'Create gig');manifest.gigs.push(row.id);save();
 checked(await host.client.from('gig_members').insert({gig_id:row.id,user_id:host.id,role:'admin'}),'Host membership');
 checked(await host.client.from('gig_setlists').insert({gig_id:row.id,setlist_id:setlist.id,setlist_name:setlist.name,position:0}),'Gig setlist');
 const gig={...row,index,host,songs,setlist,people:[host],sequence:0,input:0,wire:0};
 gig.publisher=new ScrollPublisher(message=>publish(gig,message));
 gigs.push(gig);return gig;
}
async function admit(person,gig){
 const context=await browser.newContext();
 await prepareDeploymentAccess(context,target);
 await context.addCookies([...person.jar].map(([name,value])=>({name,value,url:target.origin,httpOnly:false,secure:true,sameSite:'Lax'})));
 const start=performance.now();
 try{
  const response=await context.request.post(new URL('/api/gigs/join',target).href,{headers:{Origin:target.origin},data:{pin:gig.pin},maxRedirects:0,timeout:20000});
  const body=await response.json();assert.equal(response.status(),200,`Admission HTTP ${response.status()}: ${body.error_code}`);assert.equal(body.gig_id,gig.id,'Wrong admission gig');
  admissionTimes.push(performance.now()-start);
 }finally{await context.close();}
 gig.people.push(person);
}
async function connect(person,gig){
 const start=performance.now();person.channels=[];person.statuses.clear();
 await Promise.all(['control','sync','signaling'].map(kind=>new Promise((resolve,reject)=>{
  const channel=person.client.channel(`gig-${kind}-${gig.id}`,{config:{private:true,broadcast:{ack:true}}});person.channels.push(channel);
  channel.on('broadcast',{event:kind==='signaling'?'signal':'sync'},({payload})=>currentTracker?.receive(payload.messageId,gig.id,person.id,performance.now()));
  channel.on('system',{},payload=>socketSample(gig.index,person.index,{event:'system',kind,...summarizeSocketError(payload)}));
  const timeout=setTimeout(()=>reject(new Error('Channel subscribe deadline')),20000);
  channel.subscribe((status,error)=>{
   person.statuses.set(kind,status);
   if(status==='SUBSCRIBED'){clearTimeout(timeout);resolve();}
   else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)&&!stopping&&!person.intentionalDisconnect){
    channelEvents.push({time:Date.now(),gig:gig.index,participant:person.index,kind,status,...summarizeSocketError(error)});
    clearTimeout(timeout);reject(new Error(`Channel ${status}`));
   }
  });
 })));
 subscribeTimes.push(performance.now()-start);
}
const connected=()=>people.filter(p=>p.statuses.size===3&&[...p.statuses.values()].every(s=>s==='SUBSCRIBED')).length;
async function publish(gig,message){
 gig.wire++;
 currentTracker.expect(message.messageId,gig.id,gig.people.map(p=>p.id),performance.now(),inputTimes.get(message));
 checked(await gig.host.client.rpc('broadcast_gig_control',{p_gig_id:gig.id,p_message:message}),'Control publish');
}
async function control(gig,type='SCROLL_SYNC'){
 gig.input++;
 const sequence=++gig.sequence,message={type,messageId:randomUUID(),senderId:gig.host.id,senderSessionId:manifest.run,sequence,timestamp:Date.now(),...(type==='SCROLL_SYNC'?{position:sequence%100,percentage:(sequence%100)/100}:type==='SONG_CHANGE'?{songId:gig.songs[1].id}:{songIds:gig.songs.map(s=>s.id),setlistId:gig.setlist.id})};
 inputTimes.set(message,performance.now());
 if(type==='SCROLL_SYNC')message.songId=gig.activeSongId||gig.songs[0].id;
 if(type==='SONG_CHANGE')gig.activeSongId=message.songId;
 if(type==='SCROLL_SYNC')await gig.publisher.send(message);
 else{gig.publisher.discardBefore(message);await publish(gig,message);}
 return message;
}
async function phase(label,active,duration,interval){
 currentTracker=new DeliveryTracker();const start=performance.now(),eventsBefore=channelEvents.length,rpcTimes=[],rpcErrors=[];
 report.currentPhase={label,startedAt:new Date().toISOString(),requestedDurationMs:duration};
 let stopReason=null;const inputsBefore=active.reduce((n,g)=>n+g.input,0),wiresBefore=active.reduce((n,g)=>n+g.wire,0);
 const deadline=start+duration;
 while(performance.now()<deadline&&!stopping){
  const cycle=performance.now();
  const results=await Promise.allSettled(active.map(async gig=>{const t=performance.now();await control(gig);rpcTimes.push(performance.now()-t);}));
  for(const r of results)if(r.status==='rejected')rpcErrors.push(summarizeSocketError(r.reason));
  await sleep(Math.max(0,interval-(performance.now()-cycle)));
   if(channelEvents.length>eventsBefore){stopReason='channel-error';break;}
   if(rpcErrors.length){stopReason='publish-error';break;}
   if(currentTracker.overdue(performance.now())||currentTracker.lateCount()){stopReason='delivery-deadline';break;}
 }
 await sleep(3000);
 const result={label,gigs:active.length,clients:active.length*20,durationMs:performance.now()-start,stopReason,inputs:active.reduce((n,g)=>n+g.input,0)-inputsBefore,wirePublishes:active.reduce((n,g)=>n+g.wire,0)-wiresBefore,connected:connected(),rpc:summarize(rpcTimes),rpcErrors,channelErrors:channelEvents.length-eventsBefore,delivery:currentTracker.finish()};
 report.stages.push(result);log('phase',result);assert(!stopping,'Load interrupted');return result;
}
function assertHealthy(result){
 assert.equal(result.rpcErrors.length,0,`${result.label}: publish error`);
 assert.equal(result.channelErrors,0,`${result.label}: channel error`);
 assert.equal(result.delivery.crossGig,0,`${result.label}: cross-gig delivery`);
 assert.equal(result.delivery.missing,0,`${result.label}: delivery unobserved at cutoff`);
 assert.equal(result.delivery.late,0,`${result.label}: delivery exceeded 5-second deadline`);
 assert.equal(result.stopReason,null,`${result.label}: ${result.stopReason}`);
 assert.equal(result.connected,result.clients,`${result.label}: disconnected clients`);
 assert(result.delivery.inputToDelivery.p95<=2000,`${result.label}: input-to-delivery p95 exceeded 2 seconds`);
}
async function fastScrollPhase(){
 currentTracker=new DeliveryTracker();const start=performance.now(),eventsBefore=channelEvents.length,inputsBefore=gigs.reduce((n,g)=>n+g.input,0),wiresBefore=gigs.reduce((n,g)=>n+g.wire,0),tasks=[],rpcErrors=[];
 let stopReason=null;report.currentPhase={label:'100ms-scroll-input',startedAt:new Date().toISOString(),requestedDurationMs:30000};
 while(performance.now()-start<30000&&!stopping){
  const cycle=performance.now();
  for(const gig of gigs)tasks.push(control(gig).catch(e=>rpcErrors.push(summarizeSocketError(e))));
  await sleep(Math.max(0,100-(performance.now()-cycle)));
  if(channelEvents.length>eventsBefore||rpcErrors.length||currentTracker.overdue(performance.now())||currentTracker.lateCount()){stopReason='scroll-stress-failure';break;}
 }
 await Promise.all(tasks);await sleep(3000);
 const inputs=gigs.reduce((n,g)=>n+g.input,0)-inputsBefore,wirePublishes=gigs.reduce((n,g)=>n+g.wire,0)-wiresBefore;
 const result={label:'100ms-scroll-input',gigs:10,clients:200,durationMs:performance.now()-start,requestedInputHzPerHost:10,inputs,wirePublishes,coalescedInputs:inputs-wirePublishes,connected:connected(),stopReason,rpcErrors,channelErrors:channelEvents.length-eventsBefore,delivery:currentTracker.finish()};
 report.stages.push(result);log('phase',result);return result;
}
async function browserSample(gig){
 const person=gig.people[1];person.intentionalDisconnect=true;await person.client.removeAllChannels();await person.client.realtime.disconnect();person.statuses.clear();
 const context=await browser.newContext();await prepareDeploymentAccess(context,target);
 await context.addCookies([...person.jar].map(([name,value])=>({name,value,url:target.origin,httpOnly:false,secure:true,sameSite:'Lax'})));
 await context.route('**/*',async route=>{const h=new URL(route.request().url()).hostname;if(h.endsWith('.supabase.co')&&h!==`${ref}.supabase.co`)throw new Error('Non-staging browser backend');await route.continue();});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(summarizeSocketError(e)));
 const events=[];
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())events.push({kind:'navigation',at:Date.now(),path:new URL(frame.url()).pathname});});
 page.on('websocket',socket=>socket.on('framereceived',frame=>{
  try{
   const data=JSON.parse(String(frame.payload));
   const [, ,topic,event,payload]=Array.isArray(data)?data:[null,null,data.topic,data.event,data.payload];
   if(event==='broadcast'&&payload?.event==='sync'&&['SONG_CHANGE','SCROLL_SYNC','GIG_STATE_RESPONSE'].includes(payload.payload?.type))events.push({kind:'sync',at:Date.now(),topic,message:payload.payload});
  }catch{}
 }));
 const start=performance.now();
 try{
  await page.goto(new URL(`/gigs/${gig.id}`,target).href,{timeout:30000});
  await expect(page.getByRole('heading',{name:gig.songs[0].title,exact:true})).toBeVisible({timeout:20000});
  const cloud=page.getByRole('banner').getByText('Cloud',{exact:true});
  await expect(cloud).toBeVisible({timeout:20000});
  // Cloud is also rendered while connecting. The badge pulses until both
  // authenticated channels subscribe; a label alone is not a ready barrier.
  await expect(cloud).not.toHaveClass(/animate-pulse/,{timeout:20000});
  const readyMs=performance.now()-start,t=performance.now();const message=await control(gig,'SONG_CHANGE');
  await expect(page.getByRole('heading',{name:gig.songs[1].title,exact:true})).toBeVisible({timeout:15000});
  report.browser={gig:gig.index,readyMs,cloudRenderMs:performance.now()-t,errors,events,messageId:message.messageId};log('browser',report.browser);
 }catch(error){
  report.browserFailure={errors,events,headings:await page.locator('h1,h2').allTextContents(),worker:await page.evaluate(()=>({controlled:Boolean(navigator.serviceWorker.controller)}))};
  await page.screenshot({path:path.join(output,'browser-failure.private.png')});writeReport();throw error;
 }finally{await context.close();person.intentionalDisconnect=false;await connect(person,gig);}
}
async function recovery(gig){
 const person=gig.people[2];person.intentionalDisconnect=true;await person.client.removeAllChannels();await person.client.realtime.disconnect();person.statuses.clear();await sleep(2000);
 const start=performance.now();person.intentionalDisconnect=false;await connect(person,gig);
 currentTracker=new DeliveryTracker();await control(gig,'SETLIST_UPDATE');await sleep(3000);
 report.recovery={reconnectMs:performance.now()-start-3000,delivery:currentTracker.finish()};log('recovery',report.recovery);
}
process.on('SIGINT',()=>{report.errors.push('Interrupted');stopping=true;});
try{
 if(!cleanupOnly){
  save();browser=await chromium.launch({headless:true});
  timer=setInterval(()=>{const now=performance.now(),usage=process.cpuUsage(cpu);cpu=process.cpuUsage();report.generator.push({at:new Date().toISOString(),rssBytes:process.memoryUsage().rss,cpuPercent:(usage.user+usage.system)/1000/(now-tick)*100,eventLoopP99Ms:loop.percentile(99)/1e6,connected:connected()});tick=now;loop.reset();writeReport();},5000);
  await probe();probeTimer=setInterval(()=>void probe(),5000);
  await metrics();metricsTimer=setInterval(()=>void metrics(),60000);
  const pilot=process.argv.includes('--pilot');
  for(let i=0;i<(pilot?1:10)&&!stopping;i++){
   const host=await account(i,0),gig=await createGig(host,i);await connect(host,gig);
   for(let j=1;j<20&&!stopping;j++){const person=await account(i,j);await admit(person,gig);await connect(person,gig);}
   log('gig-ready',{gigs:gigs.length,clients:people.length,connected:connected(),auth:summarize(authTimes),admission:summarize(admissionTimes),subscription:summarize(subscribeTimes)});
   if([1,5,10].includes(i+1)){
    const result=await phase(`quiet-${i+1}-gigs`,gigs,30000,5000);
    assertHealthy(result);
    if(i===0){await browserSample(gig);await recovery(gig);}
   }
  }
  if(pilot){report.pilot=true;log('pilot-complete');}
  else{
  assert.equal(people.length,200,'200 participants required');
  await browserSample(gigs[9]);
  const busy=await phase('10-gigs-1-scroll-per-second',gigs,90000,1000);assertHealthy(busy);
  if(process.argv.includes('--diagnose-sockets')){report.diagnosticOnly=true;log('socket-diagnostic-complete');}
  else{
  assertHealthy(await fastScrollPhase());
  // Stop at the first failed capacity gate; never soak a known failing cohort.
  report.soak=await phase('60-minute-soak',gigs,3600000,5000);
  assertHealthy(report.soak);assert(report.soak.durationMs>=3600000,'Soak ended early');
  assert.equal(report.soak.delivery.missing,0,'Soak lost controls');assert.equal(report.soak.delivery.crossGig,0,'Soak cross-gig delivery');
  assert.equal(report.soak.channelErrors,0,'Soak disconnected clients');assert.equal(report.soak.rpcErrors.length,0,'Soak RPC errors');
  assert.equal(report.soak.connected,200,'Soak lost clients');
  }
  }
 }
}catch(e){const error=summarizeSocketError(e);report.errors.push(error);log('failed',{error});process.exitCode=1;}
finally{
 report.auth=summarize(authTimes);report.admission=summarize(admissionTimes);report.subscription=summarize(subscribeTimes);report.channelEvents=channelEvents;
 await metrics();await cleanup();report.finishedAt=new Date().toISOString();writeReport();
 if(report.cleanup.errors.length)process.exitCode=1;
}
