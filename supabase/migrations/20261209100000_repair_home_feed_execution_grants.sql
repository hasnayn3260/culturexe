-- Restore explicit execution grants after the home-feed functions were replaced.
-- Function replacement preserves privileges in PostgreSQL, but this repair is
-- intentionally idempotent so environments with incomplete migration runs are
-- brought back to the same secure state.

revoke all on function public.list_my_home_feed() from public, anon;
revoke all on function public.mark_home_notification_read(text) from public, anon;
revoke all on function public.mark_all_home_notifications_read() from public, anon;

grant execute on function public.list_my_home_feed() to authenticated, service_role;
grant execute on function public.mark_home_notification_read(text) to authenticated, service_role;
grant execute on function public.mark_all_home_notifications_read() to authenticated, service_role;

notify pgrst, 'reload schema';
