
-- Add delivery scheduling and worker lease fields.
alter table public.deliveries
  add column if not exists next_attempt_at timestamptz default now(),
  add column if not exists locked_at timestamptz;

create index if not exists deliveries_worker_queue_idx
on public.deliveries (
  status,
  next_attempt_at,
  created_at
);

-- Atomically claim deliveries.
-- SKIP LOCKED prevents two workers claiming the same delivery.
create or replace function public.claim_delivery_batch(
  p_limit integer default 10
)
returns setof public.deliveries
language sql
security invoker
set search_path = ''
as $$
  with candidates as (
    select d.id
    from public.deliveries d
    join public.orders o on o.id = d.order_id
    where
      o.status = 'approved'
      and d.attempt_count < 5
      and (
        (
          d.status in ('pending', 'failed')
          and (
            d.next_attempt_at is null
            or d.next_attempt_at <= now()
          )
        )
        or (
          d.status = 'processing'
          and d.locked_at < now() - interval '15 minutes'
        )
      )
    order by d.created_at
    for update of d skip locked
    limit least(greatest(coalesce(p_limit, 10), 1), 25)
  ),
  claimed as (
    update public.deliveries d
    set
      status = 'processing',
      attempt_count = d.attempt_count + 1,
      locked_at = now(),
      updated_at = now(),
      last_error = null
    from candidates c
    where d.id = c.id
    returning d.*
  )
  select * from claimed;
$$;

revoke all on function public.claim_delivery_batch(integer)
from public, anon, authenticated;

grant execute on function public.claim_delivery_batch(integer)
to service_role;
