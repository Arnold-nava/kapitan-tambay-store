-- Stops one person from flooding the store with orders and emails.
create table if not exists public.checkout_attempts (
  key text not null,
  created_at timestamptz not null default now()
);

create index if not exists checkout_attempts_key_created_at
  on public.checkout_attempts (key, created_at);

-- Only the server uses this table.
alter table public.checkout_attempts enable row level security;
revoke all on public.checkout_attempts from public, anon, authenticated;

-- Phone networks share one address between many customers, so the limit per
-- address is higher than the limit per email.
create or replace function public.allow_checkout(p_ip text, p_email text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- One at a time, so simultaneous orders cannot slip past the limit.
  perform pg_advisory_xact_lock(hashtext('allow_checkout'));

  delete from public.checkout_attempts
  where created_at < now() - interval '1 day';

  if (
    select count(*) from public.checkout_attempts
    where key = 'ip:' || p_ip and created_at > now() - interval '1 hour'
  ) >= 10 or (
    select count(*) from public.checkout_attempts
    where key = 'email:' || p_email
  ) >= 5 then
    return false;
  end if;

  insert into public.checkout_attempts (key)
  select k from unnest(array['ip:' || p_ip, 'email:' || p_email]) as k
  where k is not null;

  return true;
end;
$$;

revoke all on function public.allow_checkout(text, text)
from public, anon, authenticated;
grant execute on function public.allow_checkout(text, text) to service_role;
grant select, insert, delete on public.checkout_attempts to service_role;
