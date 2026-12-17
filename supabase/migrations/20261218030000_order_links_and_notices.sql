-- Opens one order without signing in. Sent only to its buyer.
alter table public.orders
  add column if not exists access_key uuid not null default gen_random_uuid();

-- Also stops one checkout from being saved twice.
create unique index if not exists orders_access_key_unique
  on public.orders (access_key);

-- Order updates use the same queue as product deliveries.
alter table public.deliveries
  drop constraint if exists deliveries_channel_check;

alter table public.deliveries
  add constraint deliveries_channel_check
  check (channel in (
    'email',
    'discord',
    'email_received',
    'email_receipt_needed',
    'email_rejected',
    'discord_receipt_needed',
    'discord_rejected'
  ));

create or replace function public.queue_order_notice()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_kind text;
  v_email text;
  v_discord_user_id text;
begin
  if tg_op = 'UPDATE' then
    -- The customer should not receive news that is already out of date.
    update public.deliveries
    set
      status = 'skipped',
      next_attempt_at = null,
      last_error = 'The order changed before this was sent.',
      updated_at = now()
    where order_id = new.order_id
      and channel not in ('email', 'discord')
      and status in ('pending', 'failed')
      and attempt_count < 5;
  end if;

  v_kind := case
    when tg_op = 'INSERT' then 'received'
    when new.status = 'resubmission_requested' then 'receipt_needed'
    when new.status = 'rejected' then 'rejected'
  end;

  if v_kind is null then
    return new;
  end if;

  select c.email, o.discord_user_id
  into v_email, v_discord_user_id
  from public.orders o
  join public.customers c on c.id = o.customer_id
  where o.id = new.order_id;

  insert into public.deliveries (order_id, channel, status, recipient)
  select new.order_id, n.channel, 'pending', n.recipient
  from (values
    ('email_' || v_kind, v_email),
    ('discord_' || v_kind, v_discord_user_id)
  ) as n (channel, recipient)
  where n.recipient is not null
    and n.channel <> 'discord_received'
  -- A receipt can be requested more than once for the same order.
  on conflict (order_id, channel) do update
  set
    status = 'pending',
    recipient = excluded.recipient,
    attempt_count = 0,
    next_attempt_at = null,
    locked_at = null,
    last_error = null,
    provider_message_id = null,
    sent_at = null,
    updated_at = now();

  return new;
end;
$$;

revoke all on function public.queue_order_notice()
from public, anon, authenticated;

drop trigger if exists queue_order_notice_on_insert on public.payments;
create trigger queue_order_notice_on_insert
after insert on public.payments
for each row execute function public.queue_order_notice();

drop trigger if exists queue_order_notice_on_status on public.payments;
create trigger queue_order_notice_on_status
after update of status on public.payments
for each row
when (old.status is distinct from new.status)
execute function public.queue_order_notice();

-- Same as before, plus updates for orders that are not approved.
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
      o.status = case
        when d.channel in ('email', 'discord') then 'approved'
        when d.channel in ('email_rejected', 'discord_rejected') then 'rejected'
        else 'pending_review'
      end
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
          and (
            d.locked_at is null
            or d.locked_at < now() - interval '15 minutes'
          )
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
