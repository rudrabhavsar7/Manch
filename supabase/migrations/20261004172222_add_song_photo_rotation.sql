alter table public.song_photos
  add column if not exists rotation_degrees smallint not null default 0;

alter table public.song_photos
  drop constraint if exists song_photos_rotation_degrees_check;

alter table public.song_photos
  add constraint song_photos_rotation_degrees_check
  check (rotation_degrees in (0, 90, 180, 270));

create or replace function public.save_song_photo_rotation(
  p_gig_id uuid,
  p_photo_id uuid,
  p_rotation_degrees smallint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise insufficient_privilege using message = 'Authentication required';
  end if;

  if p_rotation_degrees is null or p_rotation_degrees not in (0, 90, 180, 270) then
    raise check_violation using message = 'Rotation must be 0, 90, 180, or 270 degrees';
  end if;

  if not exists (
    select 1
    from public.song_photos sp
    join public.setlist_songs ss on ss.song_id = sp.song_id
    join public.gig_setlists gs
      on gs.setlist_id = ss.setlist_id
      and gs.gig_id = p_gig_id
    join public.gigs g on g.id = gs.gig_id
    join public.gig_members gm
      on gm.gig_id = g.id
      and gm.user_id = v_user_id
    where sp.id = p_photo_id
      and g.status <> 'ended'
      and gm.role in ('admin', 'co-admin')
  ) then
    raise insufficient_privilege using message = 'Not allowed to rotate this gig photo';
  end if;

  update public.song_photos
  set rotation_degrees = p_rotation_degrees
  where id = p_photo_id;

  if not found then
    raise no_data_found using message = 'Photo not found';
  end if;
end;
$$;

revoke all on function public.save_song_photo_rotation(uuid, uuid, smallint) from public;
revoke all on function public.save_song_photo_rotation(uuid, uuid, smallint) from anon;
grant execute on function public.save_song_photo_rotation(uuid, uuid, smallint) to authenticated;
