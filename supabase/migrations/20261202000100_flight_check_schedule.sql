-- Calls the app's flight re-check every 15 minutes. Needs the pg_cron and pg_net
-- extensions (Supabase: Database > Extensions) and two Vault secrets:
--   select vault.create_secret('https://your-site', 'airbuddy_site_url');
--   select vault.create_secret('<same value as CRON_SECRET in Vercel>', 'airbuddy_cron_secret');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('flight-check', '*/15 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'airbuddy_site_url') || '/api/cron/flight-check',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'airbuddy_cron_secret'),
      'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
$job$);
