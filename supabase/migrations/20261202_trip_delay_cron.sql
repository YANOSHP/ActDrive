-- Optional pg_cron schedule for monitor-trip-delays Edge Function.
-- Note: Replace <PROJECT_REF> and <SERVICE_ROLE_KEY> in Supabase SQL Editor if enabling via SQL,
-- or configure a Scheduled Edge Function trigger directly in the Supabase Dashboard.

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- Example cron job (uncomment and fill in your project ref + service role key to activate):
-- select cron.schedule(
--   'actdrive-monitor-trip-delays',
--   '*/5 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://<PROJECT_REF>.supabase.co/functions/v1/monitor-trip-delays',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer <SERVICE_ROLE_KEY>'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
