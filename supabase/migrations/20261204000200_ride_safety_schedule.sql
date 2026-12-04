-- Sends ride safety reminders: calls the app every 5 minutes. Uses the same Vault
-- secrets as the flight re-check (airbuddy_site_url, airbuddy_cron_secret).
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('safety-reminders', '*/5 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'airbuddy_site_url') || '/api/cron/safety-reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'airbuddy_cron_secret'),
      'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$job$);
