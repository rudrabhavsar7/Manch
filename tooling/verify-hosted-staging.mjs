import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {chromium,expect} from '@playwright/test';
import {createFixtureAccounts,cleanupStagingFixtures} from './staging-fixture-lifecycle.mjs';

const ref=process.env.STAGING_SUPABASE_PROJECT_REF;
const productionRef=process.env.PRODUCTION_SUPABASE_PROJECT_REF;
assert(/^[a-z]{20}$/.test(ref||'') && /^[a-z]{20}$/.test(productionRef||'') && ref!==productionRef && ref!=='uedphvuuunnaeaopadfz','Distinct canonical staging backend required');
assert.equal(ref,'jptintgbtccevxbczfud','Only the isolated Manch staging backend is supported');
assert.equal(process.env.VERCEL_PROJECT_ID,'prj_es3uCLPZdbVSuY2scmBC3N0euhHh','Only the isolated Manch staging project is supported');
const target=new URL(process.env.STAGING_DEPLOYMENT_URL);
assert(target.protocol==='https:' && (target.hostname==='manch-staging.vercel.app' || /^manch-staging-[a-z0-9]+-rudra-bhavsars-projects\.vercel\.app$/.test(target.hostname)),'Only an isolated staging deployment is supported');
const url=`https://${ref}.supabase.co`;
const anon=process.env.STAGING_SUPABASE_ANON_KEY;
const service=process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY;
assert(anon && service,'Staging test credentials required');
const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
fs.mkdirSync('test-results',{recursive:true});
const run=randomUUID(), users=[], resources={songs:[],setlist:null,gig:null};
const checked=(result,label)=>{if(result.error)throw new Error(`${label}: ${result.error.message}`);return result.data;};
let browser;
async function account(role) {
  const email=`staging-${run}-${role}@test.invalid`,password=`Staging1!${randomUUID()}`;
  const user=checked(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{display_name:`Staging ${role}`}}),'Create synthetic account').user;
  users.push(user.id);
  const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  checked(await client.auth.signInWithPassword({email,password}),'Verify synthetic login');
  return {id:user.id,email,password,client};
}
async function pageFor(user) {
  const context=await browser.newContext();
  await context.route('**/*',async route=>{
    const request=route.request(),host=new URL(request.url()).hostname;
    if(host.endsWith('.supabase.co') && host!==`${ref}.supabase.co`)throw new Error('Non-staging backend request');
    const headers={...request.headers()};
    if(new URL(request.url()).origin===target.origin) {
      if(process.env.VERCEL_AUTOMATION_BYPASS_SECRET)headers['x-vercel-protection-bypass']=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
      else if(process.env.VERCEL_OIDC_TOKEN)headers['x-vercel-trusted-oidc-idp-token']=process.env.VERCEL_OIDC_TOKEN;
    }
    await route.continue({headers});
  });
  const page=await context.newPage();page.setDefaultTimeout(20000);
  await page.goto(new URL('/auth/login',target).href);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password',{exact:true}).fill(user.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard/,{timeout:20000});
  return page;
}
try {
  const [host,member,attacker]=await createFixtureAccounts(account,['host','member','attacker']);
  const songs=checked(await host.client.from('songs').insert([1,2].map(n=>({title:`Staging Song ${n}`,owner_id:host.id,key:'C',content:'[Verse]\n[C]Synthetic staging chart'}))).select(),'Create charts');
  resources.songs=songs.map(s=>s.id);
  const setlist=checked(await host.client.from('setlists').insert({name:`Staging ${run}`,owner_id:host.id,privacy:'private'}).select().single(),'Create setlist');resources.setlist=setlist.id;
  checked(await host.client.from('setlist_songs').insert(songs.map((s,i)=>({setlist_id:setlist.id,song_id:s.id,position:i}))),'Add charts');
  const gig=checked(await host.client.from('gigs').insert({name:'Synthetic staging acceptance',admin_id:host.id,setlist_id:setlist.id,pin:'0000',status:'live'}).select().single(),'Create gig');resources.gig=gig.id;
  checked(await host.client.from('gig_members').insert({gig_id:gig.id,user_id:host.id,role:'admin'}),'Create host membership');
  checked(await host.client.from('gig_setlists').insert({gig_id:gig.id,setlist_id:setlist.id,setlist_name:setlist.name,position:0}),'Queue setlist');
  const discovered=checked(await attacker.client.from('gigs').select('id').eq('id',gig.id),'Read unauthorized gig');assert.equal(discovered.length,0);
  assert((await attacker.client.from('gig_members').insert({gig_id:gig.id,user_id:attacker.id,role:'co-admin'})).error);
  assert((await attacker.client.from('setlist_shares').insert({setlist_id:setlist.id,user_id:attacker.id,shared_by:host.id})).error);
  assert((await attacker.client.rpc('join_gig',{p_pin:gig.pin,p_user_id:host.id})).error);
  console.log('PASS hosted RLS: private discovery, direct membership, forged share, direct privileged RPC denied');
  browser=await chromium.launch({headless:true});
  const hostPage=await pageFor(host);
  await hostPage.goto(new URL(`/gigs/${gig.id}`,target).href);
  await expect(hostPage.getByRole('heading',{name:'Staging Song 1',exact:true})).toBeVisible();
  const memberPage=await pageFor(member);
  await memberPage.goto(new URL('/gigs/join',target).href);
  await memberPage.getByLabel('4-digit PIN').fill(gig.pin);
  await memberPage.getByRole('button',{name:'Join Gig',exact:true}).click();
  await expect(memberPage).toHaveURL(new RegExp(`/gigs/${gig.id}`),{timeout:20000});
  await expect(memberPage.getByRole('heading',{name:'Staging Song 1',exact:true})).toBeVisible();
  await expect(hostPage.getByRole('banner').getByText('Cloud',{exact:true})).toBeVisible({timeout:20000});
  await expect(memberPage.getByRole('banner').getByText('Cloud',{exact:true})).toBeVisible({timeout:20000});
  await hostPage.getByRole('button',{name:'Next song',exact:true}).click();
  await expect(memberPage.getByRole('heading',{name:'Staging Song 2',exact:true})).toBeVisible({timeout:20000});
  console.log('PASS hosted browser: login, server PIN admission, private chart read, authenticated cloud song control');
  const attackerPage=await pageFor(attacker);
  const wrong=gig.pin==='0000'?'0001':'0000';
  for(let i=0;i<11;i++){
      const response=await attackerPage.request.post(new URL('/api/gigs/join?select=nonexistent',target).href,{headers:{Origin:target.origin,Prefer:'tx=rollback',Accept:'application/vnd.pgrst.object+json',...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET?{'x-vercel-protection-bypass':process.env.VERCEL_AUTOMATION_BYPASS_SECRET}:{})},data:{pin:wrong,userId:host.id}});
    assert.equal(response.status(),i<10?400:429);
  }
  console.log('PASS hosted admission: forged identity/rollback headers cannot evade committed rate limit');
  await hostPage.screenshot({path:'test-results/staging-host-proof.png'});
  console.log('PASS hosted staging acceptance complete');
} finally {
  await cleanupStagingFixtures([
    async()=>{if(browser)await browser.close();},
    async()=>{if(resources.gig)checked(await admin.from('gigs').delete().eq('id',resources.gig),'Clean synthetic gig');},
    async()=>{if(resources.setlist)checked(await admin.from('setlists').delete().eq('id',resources.setlist),'Clean synthetic setlist');},
    async()=>{if(resources.songs.length)checked(await admin.from('songs').delete().in('id',resources.songs),'Clean synthetic charts');},
    ...users.map(id=>async()=>{checked(await admin.auth.admin.deleteUser(id),'Clean synthetic account');}),
  ]);
  console.log('Synthetic staging fixtures cleaned');
}
