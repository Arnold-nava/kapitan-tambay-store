-- One rule for what is due, used by both the timer and the sender.
-- Before, the timer could see a message the sender never takes, and call
-- the sender every 15 seconds for nothing.
create or replace view public.deliveries_due
with (security_invoker = true)
as
select d.id, d.created_at
from public.deliveries d
join public.orders o on o.id = d.order_id
left join public.payments p on p.order_id = d.order_id
where
  o.status = case
    when d.channel in ('email', 'discord') then 'approved'
    when d.channel in ('email_rejected', 'discord_rejected') then 'rejected'
    else 'pending_review'
  end
  -- Never ask for a receipt the customer has already sent.
  and (
    d.channel not like '%\_receipt\_needed'
    or p.status = 'resubmission_requested'
  )
  and d.attempt_count < 5
  and (
    (
      d.status in ('pending', 'failed')
      and (d.next_attempt_at is null or d.next_attempt_at <= now())
    )
    or (
      d.status = 'processing'
      and (d.locked_at is null or d.locked_at < now() - interval '15 minutes')
    )
  );

revoke all on public.deliveries_due from public, anon, authenticated;
grant select on public.deliveries_due to service_role;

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
    where d.id in (select id from public.deliveries_due)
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

create or replace function public.run_deliveries()
returns void
language sql
security invoker
set search_path = ''
as $$
  select net.http_post(
    url := 'https://zoerojsuuhxsvunljpmt.supabase.co/functions/v1/deliver'
  )
  where exists (select 1 from public.deliveries_due)
    -- The sender also closes messages that stopped during their last try.
    or exists (
      select 1 from public.deliveries
      where status = 'processing'
        and attempt_count >= 5
        and locked_at < now() - interval '15 minutes'
    );
$$;

-- Refuses messages that are out of date.
create or replace function public.admin_retry_delivery(
  p_delivery_id uuid,
  p_actor uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_delivery public.deliveries%rowtype;
begin
  if p_actor is null then
    raise exception 'Reviewer is required';
  end if;

  select *
  into v_delivery
  from public.deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'Delivery not found';
  end if;

  if v_delivery.status not in ('failed', 'skipped', 'sent') then
    raise exception 'This delivery is already queued';
  end if;

  update public.deliveries
  set
    status = 'pending',
    attempt_count = 0,
    next_attempt_at = now(),
    locked_at = null,
    last_error = null,
    provider_message_id = null,
    updated_at = now()
  where id = p_delivery_id;

  -- For example a request for a receipt the customer has sent since.
  if not exists (
    select 1 from public.deliveries_due where id = p_delivery_id
  ) then
    raise exception 'This message is out of date, so it was not sent again';
  end if;

  insert into public.order_logs (
    order_id, actor_user_id, actor_type, action, details
  )
  values (
    v_delivery.order_id,
    p_actor,
    'admin',
    'delivery_retried',
    jsonb_build_object(
      'channel', v_delivery.channel,
      'previous_status', v_delivery.status,
      'previous_error', v_delivery.last_error
    )
  );
end;
$$;

revoke all on function public.admin_retry_delivery(uuid, uuid)
from public, anon, authenticated;
grant execute on function public.admin_retry_delivery(uuid, uuid) to service_role;

revoke all on function public.claim_delivery_batch(integer)
from public, anon, authenticated;
grant execute on function public.claim_delivery_batch(integer) to service_role;

revoke all on function public.run_deliveries()
from public, anon, authenticated;
