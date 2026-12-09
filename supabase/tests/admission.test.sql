begin;
select plan(9);
insert into auth.users(id,email,raw_user_meta_data) values
 ('e0000000-0000-0000-0000-000000000001','admission-owner@test.invalid','{"display_name":"Owner"}'),
 ('e0000000-0000-0000-0000-000000000002','admission-member@test.invalid','{"display_name":"Member"}');
insert into public.setlists(id,name,owner_id) values
 ('e1000000-0000-0000-0000-000000000001','Admission','e0000000-0000-0000-0000-000000000001');
insert into public.gigs(id,name,admin_id,setlist_id,pin,status) values
 ('e2000000-0000-0000-0000-000000000001','Open','e0000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001','9021','live'),
 ('e2000000-0000-0000-0000-000000000002','Ended','e0000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-000000000001','9022','ended');
insert into public.gig_members(gig_id,user_id,role) values
 ('e2000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000001','admin');
set local role service_role;
set local request.jwt.claims = '{"sub":"e0000000-0000-0000-0000-000000000002","role":"service_role"}';
select is((select error_code from public.join_gig('not-a-pin',auth.uid())),'invalid_pin','malformed PIN is rejected');
select is((select error_code from public.join_gig('9022',auth.uid())),'invalid_pin','ended gig cannot be joined');
select is((select gig_id from public.join_gig('9021',auth.uid())),'e2000000-0000-0000-0000-000000000001'::uuid,'valid PIN grants admission');
select is((select role from public.gig_members where user_id=auth.uid()),'musician','new admission has musician role');
select lives_ok($$select * from public.join_gig('9021',auth.uid())$$,'repeated join is idempotent');
select is((select count(*)::integer from public.gig_members where user_id=auth.uid()),1,'duplicate membership is not created');
do $$begin for i in 1..6 loop perform public.join_gig('wrong',auth.uid()); end loop; end;$$;
select is((select error_code from public.join_gig('9021',auth.uid())),'rate_limited','failed attempts persist and throttle even valid PIN');
set local request.jwt.claims = '{"sub":"e0000000-0000-0000-0000-000000000001","role":"service_role"}';
select lives_ok($$select * from public.join_gig('9021',auth.uid())$$,'owner can rejoin existing membership');
select is((select role from public.gig_members where user_id=auth.uid()),'admin','owner rejoin never demotes admin');
select * from finish();
rollback;
