import { test, expect, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { resetSeedPasswords } from './test-helpers';

const gig='30000000-0000-0000-0000-000000000001';
const attackerId='00000000-0000-0000-0000-000000000003';
const victimId='00000000-0000-0000-0000-000000000004';

async function login(page:Page,email:string) {
  await page.goto('/auth/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password',{exact:true}).fill('Password123!');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test('an admitted musician cannot control another musician through a direct peer offer', async ({browser}) => {
  test.setTimeout(90000);
  await resetSeedPasswords();
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(url).toBe('http://127.0.0.1:54321');
  const caller=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  const setup=await admin.from('gig_members').upsert({gig_id:gig,user_id:attackerId,role:'musician'},{onConflict:'gig_id,user_id'});
  expect(setup.error).toBeNull();
  const signed=await caller.auth.signInWithPassword({email:'sarah@manch.app',password:'Password123!'});
  expect(signed.error).toBeNull();
  await caller.realtime.setAuth(signed.data.session!.access_token);
  const contexts=await Promise.all([browser.newContext(),browser.newContext(),browser.newContext()]);
  const [host,victim,attacker]=await Promise.all(contexts.map(context=>context.newPage()));
  try {
    await login(host,'rohan@manch.app');
    await host.goto(`/gigs/${gig}`);
    await expect(host.getByRole('heading',{name:'Kabira',exact:true})).toBeVisible();
    await login(victim,'priya@manch.app');
    await victim.goto('/gigs/join');
    await victim.getByLabel('4-digit PIN').fill('4821');
    await victim.getByRole('button',{name:'Join Gig',exact:true}).click();
    await expect(victim).toHaveURL(new RegExp(`/gigs/${gig}`));
    await expect(victim.getByRole('heading',{name:'Kabira',exact:true})).toBeVisible();
    await attacker.goto('/auth/login');
    const signal=caller.channel(`gig-signaling-${gig}`,{config:{private:true,broadcast:{ack:true}}});
    let acceptAnswer!:(sdp:RTCSessionDescriptionInit)=>void;
    const answer=new Promise<RTCSessionDescriptionInit>(resolve=>{acceptAnswer=resolve;});
    signal.on('broadcast',{event:'signal'},({payload})=>{
      if(payload.type==='ANSWER' && payload.to===attackerId && payload.from===victimId) acceptAnswer(payload.sdp);
    });
    await new Promise<void>((resolve,reject)=>signal.subscribe(state=>{
      if(state==='SUBSCRIBED') resolve();
      if(['CHANNEL_ERROR','TIMED_OUT'].includes(state)) reject(new Error('Local signaling unavailable'));
    }));
    const offer=await attacker.evaluate(async()=>{
      const state=window as Window & {attackPeer?:RTCPeerConnection;attackChannel?:RTCDataChannel;attackOpen?:Promise<void>};
      const peer=new RTCPeerConnection({iceServers:[]});
      const channel=peer.createDataChannel('sync');
      state.attackPeer=peer;state.attackChannel=channel;
      state.attackOpen=new Promise<void>(resolve=>{channel.onopen=()=>resolve();});
      await peer.setLocalDescription(await peer.createOffer());
      if(peer.iceGatheringState!=='complete') await new Promise<void>(resolve=>peer.addEventListener('icegatheringstatechange',()=>{
        if(peer.iceGatheringState==='complete') resolve();
      }));
      return peer.localDescription!.toJSON();
    });
    expect(await signal.send({type:'broadcast',event:'signal',payload:{type:'OFFER',from:attackerId,to:victimId,sdp:offer}})).toBe('ok');
    const response=await answer;
    await attacker.evaluate(async(sdp)=>{
      const state=window as Window & {attackPeer?:RTCPeerConnection;attackChannel?:RTCDataChannel;attackOpen?:Promise<void>};
      const peer=state.attackPeer, channel=state.attackChannel, opened=state.attackOpen;
      if(!peer || !channel || !opened) throw new Error('Attacker peer fixture is missing');
      await peer.setRemoteDescription(sdp);
      await opened;
      const pong=new Promise<void>(resolve=>{channel.onmessage=event=>{if(JSON.parse(event.data).type==='PONG')resolve();};});
      channel.send(JSON.stringify({type:'SONG_CHANGE',songId:'10000000-0000-0000-0000-000000000003',timestamp:Date.now()+1000}));
      channel.send(JSON.stringify({type:'PING',from:'attacker',timestamp:Date.now()}));
      await pong; // Ordered-channel barrier proves the forged event was processed.
    },response);
    await victim.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await expect(victim.getByRole('heading',{name:'Kabira',exact:true})).toBeVisible();
    await host.getByRole('button',{name:'Next song',exact:true}).click();
    await expect(host.getByRole('heading',{name:'Kabira',exact:true})).not.toBeVisible();
    const title=await host.getByRole('heading',{level:1}).last().innerText();
    await expect(victim.getByRole('heading',{name:title,exact:true})).toBeVisible();
  } finally {
    await caller.removeAllChannels();
    await Promise.all(contexts.map(context=>context.close()));
  }
});
