-- Restrict gig sync and WebRTC signaling topics to authenticated gig members.
-- realtime.messages already has RLS enabled and must not be altered here.

drop policy if exists "Gig members can receive realtime broadcasts"
  on realtime.messages;

create policy "Gig members can receive realtime broadcasts"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and exists (
      select 1
      from public.gig_members gm
      where gm.user_id = (select auth.uid())
        and (select realtime.topic()) in (
          'gig-sync-' || gm.gig_id::text,
          'gig-control-' || gm.gig_id::text,
          'gig-signaling-' || gm.gig_id::text
        )
    )
  );

drop policy if exists "Gig members can send realtime broadcasts"
  on realtime.messages;
drop policy if exists "Gig members can send member realtime broadcasts"
  on realtime.messages;

create policy "Gig members can send member realtime broadcasts"
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and exists (
      select 1
      from public.gig_members gm
      where gm.user_id = (select auth.uid())
        and (select realtime.topic()) in (
          'gig-sync-' || gm.gig_id::text,
          'gig-signaling-' || gm.gig_id::text
        )
    )
  );

drop policy if exists "Gig admins can send control realtime broadcasts"
  on realtime.messages;

create policy "Gig admins can send control realtime broadcasts"
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and exists (
      select 1
      from public.gig_members gm
      where gm.user_id = (select auth.uid())
        and gm.role in ('admin', 'co-admin')
        and (select realtime.topic()) = 'gig-control-' || gm.gig_id::text
    )
  );
