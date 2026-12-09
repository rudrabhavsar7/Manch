begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email, raw_user_meta_data) values
 ('a0000000-0000-0000-0000-000000000001', 'owner-a@test.invalid', '{"display_name":"Owner A"}'),
 ('a0000000-0000-0000-0000-000000000002', 'owner-b@test.invalid', '{"display_name":"Owner B"}'),
 ('a0000000-0000-0000-0000-000000000003', 'coadmin@test.invalid', '{"display_name":"Co-admin"}');
insert into public.setlists (id,name,owner_id) values
 ('b0000000-0000-0000-0000-000000000001','Private A','a0000000-0000-0000-0000-000000000001'),
 ('b0000000-0000-0000-0000-000000000002','Private B','a0000000-0000-0000-0000-000000000002');
insert into public.songs(id,title,owner_id) values
 ('d0000000-0000-0000-0000-000000000001','Private song A','a0000000-0000-0000-0000-000000000001');
-- Simulate an invalid grant left over from the pre-P0 policy.
insert into public.setlist_shares(setlist_id,user_id,shared_by) values
 ('b0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000002');
insert into public.gigs (id,name,admin_id,setlist_id,pin,status) values
 ('c0000000-0000-0000-0000-000000000001','Gig A','a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','9011','live'),
 ('c0000000-0000-0000-0000-000000000002','Reserved','a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','9014','live');
insert into public.gig_members (gig_id,user_id,role) values
 ('c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','admin'),
 ('c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000003','co-admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*)::integer from public.setlist_shares where user_id=auth.uid()),0,'legacy invalid shares are hidden');
select is((select count(*)::integer from public.setlists where id='b0000000-0000-0000-0000-000000000001'),0,'legacy invalid share cannot expose private setlist');
select is((select count(*)::integer from public.songs where id='d0000000-0000-0000-0000-000000000001'),0,'legacy invalid share cannot expose private song');
select throws_ok($$select * from public.join_gig('9011','a0000000-0000-0000-0000-000000000001')$$,
 '42501',null,'authenticated clients cannot invoke privileged admission directly');
select throws_ok($$insert into public.setlist_shares(setlist_id,user_id,shared_by)
 values('b0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000002')$$,
 '42501',null,'unrelated user cannot self-share private setlist');
select throws_ok($$insert into public.gigs(name,admin_id,setlist_id,pin,status)
 values('Forged','a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000001','9012','live')$$,
 '42501',null,'private setlist cannot be attached to attacker gig');
select is((select count(*)::integer from public.gigs where id='c0000000-0000-0000-0000-000000000001'),0,'unrelated live gig is not enumerable');
select throws_ok($$insert into public.gig_members(gig_id,user_id,role)
 values('c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','musician')$$,
 '42501',null,'direct admission cannot bypass PIN');
select throws_ok($$insert into public.setlist_songs(setlist_id,song_id)
 values('b0000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000001')$$,
 '42501',null,'a private song cannot be laundered through an owned setlist');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok($$update public.gigs set admin_id='a0000000-0000-0000-0000-000000000003'
 where id='c0000000-0000-0000-0000-000000000001'$$,
 '42501',null,'co-admin cannot seize ownership');
select lives_ok($$update public.gigs set name='Rehearsal'
 where id='c0000000-0000-0000-0000-000000000001'$$,'co-admin permitted updates remain usable');
select lives_ok($$select public.broadcast_gig_control('c0000000-0000-0000-0000-000000000001','{"type":"GIG_STATUS","status":"live","timestamp":123}')$$,
 'current co-admin can publish authoritative control');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$insert into public.setlist_shares(setlist_id,user_id,shared_by)
 values('b0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000001')$$,
 'owner can intentionally share');
select is((select admin_id from public.gigs where id='c0000000-0000-0000-0000-000000000001'),
 'a0000000-0000-0000-0000-000000000001'::uuid,'owner remains unchanged');
select is((select count(*)::integer from public.gig_members where gig_id='c0000000-0000-0000-0000-000000000001'),2,'unauthorized admission did not persist');
select is((select count(*)::integer from public.setlists where id='b0000000-0000-0000-0000-000000000001'),1,'owner can still read own private setlist');
select lives_ok($$insert into public.setlist_songs(setlist_id,song_id)
 values('b0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001')$$,
 'owner can still attach an accessible song');
select throws_ok($$update public.gig_members set user_id='a0000000-0000-0000-0000-000000000002'
 where gig_id='c0000000-0000-0000-0000-000000000001' and user_id='a0000000-0000-0000-0000-000000000003'$$,
 '42501',null,'even owner cannot retarget membership identity');
select throws_ok($$update public.gigs set pin='1230' where id='c0000000-0000-0000-0000-000000000001'$$,
 '42501',null,'clients cannot assign admission PINs');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select lives_ok($$insert into public.gigs(name,admin_id,setlist_id,pin,status)
 values('Own B','a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','9014','live')$$,
 'server allocates PIN without exposing collision with hidden gig');
reset role;
update public.gig_members set role='musician' where user_id='a0000000-0000-0000-0000-000000000003';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok($$select public.broadcast_gig_control('c0000000-0000-0000-0000-000000000001','{"type":"GIG_STATUS","status":"ended","timestamp":124}')$$,
 '42501',null,'demotion revokes control publishing immediately');
select * from finish();
rollback;
