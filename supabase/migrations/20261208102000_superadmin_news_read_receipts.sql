-- Allow a super admin previewing another organisation to record only their own
-- news read receipt. This does not modify or impersonate a client's read state.
create or replace function public.can_read_news_update(p_news_update_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.news_updates as update_record
    join public.news_update_organisations as target
      on target.news_update_id = update_record.id
    where update_record.id = p_news_update_id
      and update_record.published
      and update_record.published_at <= now()
      and (
        target.organisation_id = (
          select profile.org_id
          from public.profiles as profile
          where profile.id = auth.uid()
        )
        or exists (
          select 1
          from public.profiles as profile
          where profile.id = auth.uid()
            and profile.role in ('superadmin', 'super_admin')
            and coalesce(profile.active, true)
        )
      )
  );
$$;

revoke all on function public.can_read_news_update(uuid) from public;
revoke all on function public.can_read_news_update(uuid) from anon;
grant execute on function public.can_read_news_update(uuid) to authenticated;
