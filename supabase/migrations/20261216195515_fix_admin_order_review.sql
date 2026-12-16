
-- Ensure one payment record per order.
create unique index if not exists payments_order_id_unique
on public.payments (order_id);

-- Atomic administrator payment review.
-- SECURITY INVOKER is sufficient because the Edge Function
-- calls this RPC using the service_role client.
create or replace function public.admin_review_order(
  p_order_id uuid,
  p_action text,
  p_note text,
  p_actor uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_customer public.customers%rowtype;
  v_next_status text;
begin
  if p_action not in (
    'verified',
    'rejected',
    'resubmission_requested'
  ) then
    raise exception 'Invalid review action';
  end if;

  if p_actor is null then
    raise exception 'Reviewer is required';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status <> 'pending_review' then
    raise exception 'This order has already been reviewed';
  end if;

  select *
  into v_payment
  from public.payments
  where order_id = p_order_id
  for update;

  if not found or v_payment.status <> 'pending' then
    raise exception 'No pending payment is available for review';
  end if;

  select *
  into v_customer
  from public.customers
  where id = v_order.customer_id;

  if not found then
    raise exception 'Customer not found';
  end if;

  v_next_status := case
    when p_action = 'verified' then 'approved'
    when p_action = 'rejected' then 'rejected'
    else 'pending_review'
  end;

  update public.payments
  set
    status = p_action,
    reviewer_user_id = p_actor,
    reviewed_at = now(),
    reviewer_note = nullif(trim(p_note), '')
  where id = v_payment.id;

  update public.orders
  set
    status = v_next_status,
    updated_at = now()
  where id = p_order_id;

  if p_action = 'verified' then
    insert into public.deliveries (
      order_id,
      channel,
      status,
      recipient
    )
    values (
      p_order_id,
      'email',
      'pending',
      v_customer.email
    )
    on conflict (order_id, channel) do nothing;

    if v_customer.discord_user_id is not null then
      insert into public.deliveries (
        order_id,
        channel,
        status,
        recipient
      )
      values (
        p_order_id,
        'discord',
        'pending',
        v_customer.discord_user_id
      )
      on conflict (order_id, channel) do nothing;
    end if;
  end if;

  insert into public.order_logs (
    order_id,
    actor_user_id,
    actor_type,
    action,
    details
  )
  values (
    p_order_id,
    p_actor,
    'admin',
    'payment_' || p_action,
    jsonb_build_object(
      'note', nullif(trim(p_note), ''),
      'payment_id', v_payment.id
    )
  );

  return jsonb_build_object(
    'success', true,
    'order_id', p_order_id,
    'order_status', v_next_status,
    'payment_status', p_action
  );
end;
$$;

-- Only the trusted Edge Function service role can call this RPC.
revoke all on function public.admin_review_order(uuid,text,text,uuid)
from public, anon, authenticated;

grant execute on function public.admin_review_order(uuid,text,text,uuid)
to service_role;
