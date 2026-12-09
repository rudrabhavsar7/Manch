-- Read-only inventory. Review every cross-owner gig before P0 migration.
-- Do not run destructive cleanup automatically: historical consent is ambiguous.
select g.id as gig_id, g.admin_id, g.setlist_id, s.owner_id as setlist_owner_id
from public.gigs g join public.setlists s on s.id=g.setlist_id
where g.admin_id<>s.owner_id;

-- These share rows have invalid ownership attribution and are hidden by the new
-- restrictive policy. Export for owner review rather than deleting user data.
select sh.id as share_id, sh.setlist_id, sh.shared_by, s.owner_id
from public.setlist_shares sh join public.setlists s on s.id=sh.setlist_id
where sh.shared_by<>s.owner_id;
