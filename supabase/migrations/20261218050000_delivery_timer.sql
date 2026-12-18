-- Sends waiting messages without a separate server.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.run_deliveries()
returns void
language sql
security invoker
set search_path = ''
as $$
  -- Calls the function only when there is something to send.
  select net.http_post(
    url := 'https://zoerojsuuhxsvunljpmt.supabase.co/functions/v1/deliver'
  )
  where exists (
    select 1
    from public.deliveries d
    where (
        d.status in ('pending', 'failed')
        and d.attempt_count < 5
        and (d.next_attempt_at is null or d.next_attempt_at <= now())
      )
      or (
        d.status = 'processing'
        and (
          d.locked_at is null
          or d.locked_at < now() - interval '15 minutes'
        )
      )
  );
$$;

revoke all on function public.run_deliveries()
from public, anon, authenticated;

select cron.schedule(
  'run-deliveries', '15 seconds', 'select public.run_deliveries()'
);

-- The timer logs every run. Keep two days.
select cron.schedule(
  'clean-timer-log',
  '0 19 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$
);
