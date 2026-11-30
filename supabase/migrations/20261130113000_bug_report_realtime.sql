-- Allow authenticated reporters to receive RLS-filtered status changes for
-- their own issue reports. Existing owner/staff select policies remain the
-- authority for which rows each realtime subscriber may receive.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'bug_reports'
  ) then
    alter publication supabase_realtime add table public.bug_reports;
  end if;
end;
$$;

notify pgrst, 'reload schema';
