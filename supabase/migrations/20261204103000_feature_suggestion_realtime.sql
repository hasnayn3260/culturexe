-- Publish feature-request status changes to authenticated reporters and staff.
-- Row-level security remains the authority for which changed rows each client
-- can receive.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'feature_requests'
  ) then
    alter publication supabase_realtime add table public.feature_requests;
  end if;
end
$$;
