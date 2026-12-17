-- Payment methods are named by the admin, so a fixed list rejected orders
-- paid through any method other than GCash and Maya.
alter table public.payments
  drop constraint if exists payments_method_check;

alter table public.payments
  add constraint payments_method_check
  check (length(btrim(method)) between 1 and 100);

-- Attach a replacement receipt after an admin asked for a new one.
create or replace function public.resubmit_payment_receipt(
  p_order_id uuid,
  p_receipt_path text,
  p_payment_reference text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
begin
  perform 1
  from public.orders
  where id = p_order_id and status = 'pending_review'
  for update;

  if not found then
    raise exception 'A new receipt is not needed for this order';
  end if;

  select *
  into v_payment
  from public.payments
  where order_id = p_order_id
  for update;

  if not found or v_payment.status <> 'resubmission_requested' then
    raise exception 'A new receipt is not needed for this order';
  end if;

  update public.payments
  set
    status = 'pending',
    receipt_storage_path = p_receipt_path,
    payment_reference = coalesce(
      nullif(btrim(p_payment_reference), ''),
      payment_reference
    ),
    submitted_at = now(),
    reviewed_at = null,
    reviewer_user_id = null
  where id = v_payment.id;

  update public.orders set updated_at = now() where id = p_order_id;

  -- The previous receipt is kept in storage as part of the audit trail.
  insert into public.order_logs (order_id, actor_type, action, details)
  values (
    p_order_id,
    'system',
    'receipt_resubmitted',
    jsonb_build_object(
      'payment_id', v_payment.id,
      'previous_receipt_path', v_payment.receipt_storage_path
    )
  );
end;
$$;

-- Queue a delivery again, recording which admin asked for it.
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

-- Revenue counts approved orders only, in the month they were placed.
create or replace function public.admin_store_insights()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with approved as (
    select *
    from public.orders
    where status = 'approved'
  )
  select jsonb_build_object(
    'totals', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.currency)
      from (
        select
          currency,
          count(*) as orders,
          sum(amount_due) as revenue,
          coalesce(sum(amount_due) filter (
            where created_at >= now() - interval '30 days'
          ), 0) as revenue_30_days
        from approved
        group by currency
      ) t
    ), '[]'::jsonb),

    'products', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.revenue desc)
      from (
        select
          product_name_snapshot as name,
          currency,
          count(*) as orders,
          sum(amount_due) as revenue
        from approved
        group by product_name_snapshot, currency
      ) t
    ), '[]'::jsonb),

    'months', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.month desc, t.currency)
      from (
        select
          to_char(created_at at time zone 'Asia/Manila', 'YYYY-MM') as month,
          currency,
          count(*) as orders,
          sum(amount_due) as revenue
        from approved
        where created_at >= now() - interval '12 months'
        group by 1, 2
      ) t
    ), '[]'::jsonb),

    'customers', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.last_order_at desc nulls last)
      from (
        select
          c.id,
          c.email,
          c.discord_username,
          count(o.id) as orders,
          count(o.id) filter (where o.status = 'approved') as approved_orders,
          array_remove(array_agg(distinct o.product_name_snapshot)
            filter (where o.status = 'approved'), null) as products,
          max(o.created_at) as last_order_at
        from public.customers c
        left join public.orders o on o.customer_id = c.id
        group by c.id
        order by max(o.created_at) desc nulls last
        limit 200
      ) t
    ), '[]'::jsonb),

    'failed_deliveries', (
      select count(*) from public.deliveries where status = 'failed'
    )
  );
$$;

-- Only the trusted Edge Functions may call these.
revoke all on function public.resubmit_payment_receipt(uuid, text, text)
from public, anon, authenticated;
revoke all on function public.admin_retry_delivery(uuid, uuid)
from public, anon, authenticated;
revoke all on function public.admin_store_insights()
from public, anon, authenticated;

grant execute on function public.resubmit_payment_receipt(uuid, text, text)
to service_role;
grant execute on function public.admin_retry_delivery(uuid, uuid)
to service_role;
grant execute on function public.admin_store_insights()
to service_role;
