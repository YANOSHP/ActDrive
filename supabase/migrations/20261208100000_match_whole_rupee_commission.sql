-- Allow bank-credit webhook auto-matching when payer sends the whole-rupee rounded-up
-- commission (ceil(base_fare * commission_percent / 100)) with matching UTR, while
-- preserving exact amount_due matching for paise-allocated payments.
create or replace function public.match_bank_credit(p_credit_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  c public.bank_credits;
  v public.commission_payments;
  v_count int;
  v_rounded_rupees numeric;
begin
  select * into c from public.bank_credits where id = p_credit_id;
  if not found or c.status in ('matched', 'ignored') then
    return jsonb_build_object('matched', c.status = 'matched', 'paymentId', c.payment_id);
  end if;
  if not c.trusted then
    return jsonb_build_object('matched', false, 'reason', 'untrusted_sender');
  end if;

  -- 1. A payer already gave this UPI reference.
  if c.utr is not null then
    select * into v from public.commission_payments
    where utr = c.utr and status in ('pending', 'submitted', 'rejected', 'expired')
    limit 1;
    if found then
      v_rounded_rupees := greatest(
        1,
        ceil(
          case
            when coalesce(v.base_fare, 0) > 0 and coalesce(v.commission_percent, 0) > 0
              then (v.base_fare * v.commission_percent) / 100.0
            else v.amount_due
          end
        )
      );
      if v.amount_due = c.amount or c.amount = v_rounded_rupees or c.amount = v.commission_amount then
        perform public.apply_commission_verified(v.id, 'bank_alert', c.id, null);
        return jsonb_build_object('matched', true, 'paymentId', v.id);
      end if;
      update public.bank_credits
      set status = 'ambiguous',
          note = 'UPI reference matches payment ' || v.id || ' but the amount differs (expected ₹' || v_rounded_rupees || ').'
      where id = c.id;
      return jsonb_build_object('matched', false, 'reason', 'amount_mismatch', 'paymentId', v.id);
    end if;
  end if;

  -- 2. The unique amount, for a payment created before the money arrived.
  select count(*) into v_count from public.commission_payments
  where amount_due = c.amount
    and status in ('pending', 'submitted', 'rejected', 'expired')
    and created_at <= c.credited_at + interval '10 minutes'
    and created_at >= c.credited_at - interval '2 days'
    and (utr is null or c.utr is null or utr = c.utr);

  if v_count = 1 then
    select * into v from public.commission_payments
    where amount_due = c.amount
      and status in ('pending', 'submitted', 'rejected', 'expired')
      and created_at <= c.credited_at + interval '10 minutes'
      and created_at >= c.credited_at - interval '2 days'
      and (utr is null or c.utr is null or utr = c.utr);
    perform public.apply_commission_verified(v.id, 'bank_alert', c.id, null);
    return jsonb_build_object('matched', true, 'paymentId', v.id);
  end if;

  if v_count > 1 then
    update public.bank_credits set status = 'ambiguous', note = v_count || ' open payments have this amount.' where id = c.id;
    return jsonb_build_object('matched', false, 'reason', 'ambiguous');
  end if;
  return jsonb_build_object('matched', false, 'reason', 'no_payment');
end;
$$;
