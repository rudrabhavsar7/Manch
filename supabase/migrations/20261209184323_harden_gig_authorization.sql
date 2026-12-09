-- Restrict sharing, setlist references, delegated ownership, and admission.
-- Existing migrations remain immutable. Test this migration locally/staging first.
create schema if not exists manch_private;
revoke all on schema manch_private from public, anon, authenticated;

-- Historical cross-owner references have no reliable authorization provenance.
-- Stop for explicit review rather than silently preserving or deleting access.
do $$ begin
  if exists (select 1 from public.gigs g join public.setlists s on s.id=g.setlist_id where s.owner_id <> g.admin_id) then
    raise exception 'P0 preflight: review historical cross-owner gig references before migration';
  end if;
end $$;

create table manch_private.gig_activation_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 1
);
alter table manch_private.gig_activation_attempts enable row level security;
revoke all on manch_private.gig_activation_attempts from public, anon, authenticated;

drop policy if exists "Setlist owner can manage shares" on public.setlist_shares;
create policy "Setlist owner can manage shares"
  on public.setlist_shares for all to authenticated
  using (public.is_setlist_owner(setlist_id, (select auth.uid())))
  with check (public.is_setlist_owner(setlist_id, (select auth.uid()))
    and shared_by = (select auth.uid()));
create policy "Only valid share attribution is readable" on public.setlist_shares
  as restrictive for all to authenticated
  using (public.is_setlist_owner(setlist_id, shared_by))
  with check (public.is_setlist_owner(setlist_id, shared_by));

drop policy if exists "Anyone can find active gigs by PIN" on public.gigs;
drop policy if exists "Users can insert themselves as members" on public.gig_members;
drop policy if exists "Users can update own membership" on public.gig_members;

create function manch_private.guard_gig_identifiers()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  candidate text;
  attempt_count integer;
begin
  -- Service administration and migration seeds do not carry a user JWT.
  -- Anonymous clients still have no write policy granting them access.
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and (new.admin_id is distinct from old.admin_id or new.id is distinct from old.id) then
    raise exception 'Gig ownership identifiers are immutable' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.pin is distinct from old.pin then
    raise exception 'Admission PIN is assigned by the server' using errcode='42501';
  end if;
  if tg_op = 'INSERT' or new.setlist_id is distinct from old.setlist_id then
    if not exists (select 1 from public.setlists s where s.id = new.setlist_id and s.owner_id = auth.uid())
      and not (tg_op = 'UPDATE' and exists (
        select 1 from public.gig_setlists q where q.gig_id = old.id and q.setlist_id = new.setlist_id
      )) then
      raise exception 'Setlist is not authorized for this gig' using errcode = '42501';
    end if;
  end if;
  if new.status='live' and (tg_op='INSERT' or old.status<>'live') then
    insert into manch_private.gig_activation_attempts as counter(user_id) values(auth.uid())
    on conflict(user_id) do update set
      attempts=case when counter.window_started_at < now()-interval '5 minutes' then 1 else counter.attempts+1 end,
      window_started_at=case when counter.window_started_at < now()-interval '5 minutes' then now() else counter.window_started_at end
    returning attempts into attempt_count;
    if attempt_count>10 then raise exception 'Too many gig activations. Wait 5 minutes.' using errcode='42501'; end if;
    -- Serialize allocation with activation writes so uniqueness cannot leak
    -- caller-chosen PIN occupancy through constraint failures.
    perform pg_catalog.pg_advisory_xact_lock(718042611);
    for i in 1..500 loop
      candidate := pg_catalog.lpad(((pg_catalog.get_byte(extensions.gen_random_bytes(2),0)*256
        + pg_catalog.get_byte(extensions.gen_random_bytes(2),1)) % 10000)::text,4,'0');
      if not exists(select 1 from public.gigs g where g.status='live' and g.pin=candidate) then
        new.pin:=candidate;
        return new;
      end if;
    end loop;
    raise exception 'No admission PIN available' using errcode='54000';
  end if;
  return new;
end;
$$;
revoke all on function manch_private.guard_gig_identifiers() from public, anon, authenticated;
create trigger guard_gig_identifiers before insert or update on public.gigs
  for each row execute function manch_private.guard_gig_identifiers();

create function manch_private.guard_membership_identifiers()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.gig_id is distinct from old.gig_id or new.user_id is distinct from old.user_id or new.id is distinct from old.id then
    raise exception 'Membership identifiers are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function manch_private.guard_membership_identifiers() from public, anon, authenticated;
create trigger guard_membership_identifiers before update on public.gig_members
  for each row execute function manch_private.guard_membership_identifiers();

-- An owned destination setlist is not authorization to reference any private song.
-- SECURITY INVOKER intentionally checks the caller's existing song read policies.
create function manch_private.guard_setlist_song()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and not exists (select 1 from public.songs s where s.id = new.song_id) then
    raise exception 'Song is not accessible' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function manch_private.guard_setlist_song() from public, anon, authenticated;
create trigger guard_setlist_song before insert or update on public.setlist_songs
  for each row execute function manch_private.guard_setlist_song();

create table manch_private.gig_join_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 1 check (attempts > 0)
);
alter table manch_private.gig_join_attempts enable row level security;
revoke all on manch_private.gig_join_attempts from public, anon, authenticated;

create function public.join_gig(p_pin text, p_user_id uuid)
returns table (gig_id uuid, setlist_id uuid, error_code text)
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := p_user_id;
  attempt_count integer;
  selected_gig public.gigs%rowtype;
begin
  if caller is null or auth.role() <> 'service_role' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Upsert serializes concurrent attempts per identity. Return failures instead
  -- of raising so failed PIN attempts are committed and cannot bypass the limit.
  insert into manch_private.gig_join_attempts as attempts (user_id)
    values (caller)
  on conflict (user_id) do update set
    attempts = case when attempts.window_started_at < now() - interval '5 minutes' then 1 else attempts.attempts + 1 end,
    window_started_at = case when attempts.window_started_at < now() - interval '5 minutes' then now() else attempts.window_started_at end
  returning attempts into attempt_count;

  if attempt_count > 10 then
    return query select null::uuid, null::uuid, 'rate_limited'::text;
    return;
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    return query select null::uuid, null::uuid, 'invalid_pin'::text;
    return;
  end if;
  select g.* into selected_gig from public.gigs g where g.pin = p_pin and g.status = 'live' for share;
  if not found then
    return query select null::uuid, null::uuid, 'invalid_pin'::text;
    return;
  end if;

  insert into public.gig_members (gig_id, user_id, role)
    values (selected_gig.id, caller, 'musician')
    on conflict on constraint gig_members_gig_id_user_id_key do nothing;
  return query select selected_gig.id, selected_gig.setlist_id, null::text;
end;
$$;
revoke all on function public.join_gig(text, uuid) from public, anon, authenticated;
grant execute on function public.join_gig(text, uuid) to service_role;

-- Channel INSERT authorization is cached on sockets. Validate the current
-- membership on every control publish and emit the event from the database.
drop policy if exists "Gig admins can send control realtime broadcasts" on realtime.messages;
create function public.broadcast_gig_control(p_gig_id uuid, p_message jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.gig_members m where m.gig_id=p_gig_id
    and m.user_id=auth.uid() and m.role in ('admin','co-admin')) then
    raise exception 'Current control permission required' using errcode='42501';
  end if;
  if pg_catalog.octet_length(p_message::text)>65536 or p_message->>'type' not in
    ('SONG_CHANGE','PHOTO_ROTATION_SAVED','SCROLL_SYNC','SETLIST_UPDATE','MEMBER_ROLE','GIG_STATUS','GIG_STATE_RESPONSE')
    or p_message->>'type' is null then
    raise exception 'Invalid control message' using errcode='22023';
  end if;
  perform realtime.send(p_message, 'sync', 'gig-control-' || p_gig_id::text, true);
end;
$$;
revoke all on function public.broadcast_gig_control(uuid,jsonb) from public, anon;
grant execute on function public.broadcast_gig_control(uuid,jsonb) to authenticated;
