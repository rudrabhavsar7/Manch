import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

test('admission limits survive hostile response headers and direct RPC is forbidden', async ({page}) => {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(url).toBe('http://127.0.0.1:54321');
  const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
  const email=`admission-${randomUUID()}@test.invalid`;
  const password=`Test-${randomUUID()}!`;
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{display_name:'Admission test'}});
  expect(created.error).toBeNull();
  const userId=created.data.user!.id;
  try {
    const caller=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false}});
    expect((await caller.auth.signInWithPassword({email,password})).error).toBeNull();
    const direct=await caller.rpc('join_gig',{p_pin:'4821',p_user_id:'00000000-0000-0000-0000-000000000001'});
    expect(direct.error).not.toBeNull();

    await page.goto('/auth/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await expect(page).toHaveURL(/\/dashboard/);
    const occupied=await admin.from('gigs').select('pin').eq('status','live');
    const pins=new Set(occupied.data?.map(g=>g.pin));
    const wrong=Array.from({length:10000},(_,i)=>String(i).padStart(4,'0')).find(pin=>!pins.has(pin))!;
    const origin=new URL(page.url()).origin;
    for(let i=0;i<11;i++) {
      const result=await page.request.post('/api/gigs/join?select=nonexistent',{
        headers:{Origin:origin,Prefer:'tx=rollback','Accept':'application/vnd.pgrst.object+json'},
        data:{pin:wrong,userId:'00000000-0000-0000-0000-000000000001'},
      });
      expect(result.status()).toBe(i<10?400:429);
      expect((await result.json()).error_code).toBe(i<10?'invalid_pin':'rate_limited');
    }
    const membership=await admin.from('gig_members').select('id').eq('user_id',userId);
    expect(membership.data).toHaveLength(0);
  } finally {
    await admin.auth.admin.deleteUser(userId);
  }
});
