-- Commission payments straight to ActDrive's bank account over UPI, with no payment gateway.
--
-- Rules:
--   * The car owner chooses at booking time:
--       owner_upfront  The owner pays their commission (3%) before the booking is confirmed.
--                      The booking waits in 'awaiting_payment', hidden from drivers, until that
--                      payment is verified. The driver pays their own 3% after the ride.
--       driver_full    The owner pays nothing to ActDrive. The booking opens right away and the
--                      driver pays both shares (6%) after the ride.
--   * The driver's commission is created only when the ride is completed, and the share it
--     includes follows the owner's verified payment, so nobody is charged twice.
--   * Opening a UPI app or coming back to ActDrive proves nothing. A payment counts only when
--     it is matched to a credit alert from ActDrive's bank, or when an admin approves it.
--
-- How a payment is matched: every payment gets its own amount (the commission plus 1-99 paise,
-- unique among open payments), so a bank credit alert for exactly that amount identifies it.
-- Credit alerts arrive through the bank-credit-webhook Edge Function (SMS or email forwarding)
-- and are matched by record_bank_credit(). Anything that does not match cleanly waits for an
-- admin in the Payments page.
--
-- No wallets, coins or balances: each commission is its own payment for one booking.
--
-- Safe to re-run. Apply to dev first, and to production together with the app build that uses it.

begin;

-- ─── 1. Settings ────────────────────────────────────────────────────────────────────────────

insert into public.config (key, value)
values ('payments', jsonb_build_object(
  'upiId', 'yanoyano8045@oksbi',
  'payeeName', 'ActDrive',
  'qrImageUrl', '/payments/actdrive-gpay-qr.jpg',
  'ownerCommissionPercent', 3,
  'driverCommissionPercent', 3,
  'paymentWindowMinutes', 15))
on conflict (key) do nothing;

-- The payment settings with defaults filled in. Percentages are clamped to a sane range.
create or replace function public.payment_settings()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v jsonb;
  v_owner numeric;
  v_driver numeric;
  v_window int;
begin
  v := jsonb_build_object('upiId', '', 'payeeName', 'ActDrive', 'qrImageUrl', '', 'ownerCommissionPercent', 3,
                          'driverCommissionPercent', 3, 'paymentWindowMinutes', 15)
       || coalesce((select value from public.config where key = 'payments'), '{}'::jsonb);
  begin
    v_owner := least(greatest(coalesce((v->>'ownerCommissionPercent')::numeric, 3), 0), 50);
    v_driver := least(greatest(coalesce((v->>'driverCommissionPercent')::numeric, 3), 0), 50);
    v_window := least(greatest(coalesce((v->>'paymentWindowMinutes')::int, 15), 5), 120);
  exception when others then
    v_owner := 3; v_driver := 3; v_window := 15;
  end;
  return v || jsonb_build_object('ownerCommissionPercent', v_owner, 'driverCommissionPercent', v_driver,
                                 'paymentWindowMinutes', v_window, 'upiId', btrim(coalesce(v->>'upiId', '')));
end;
$$;

-- ─── 2. Tables ──────────────────────────────────────────────────────────────────────────────

alter table public.bookings add column if not exists commission_option text;
alter table public.bookings drop constraint if exists bookings_commission_option_check;
alter table public.bookings add constraint bookings_commission_option_check
  check (commission_option is null or commission_option in ('owner_upfront', 'driver_full'));

create table if not exists public.commission_payments (
  id text primary key default ('cpay_' || replace(gen_random_uuid()::text, '-', '')),
  booking_id text not null,
  payer_id text not null,
  payer_role text not null check (payer_role in ('owner', 'driver')),
  base_fare numeric(10,2) not null default 0,
  commission_percent numeric(5,2) not null,
  commission_amount numeric(10,2) not null,       -- the commission, in whole rupees
  amount_due numeric(10,2) not null,              -- what the payer sends: commission minus unique paise
  includes_owner_share boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending', 'submitted', 'verified', 'rejected', 'expired', 'cancelled')),
  utr text,
  proof_path text,
  submitted_at timestamptz,
  expires_at timestamptz,
  verified_at timestamptz,
  verified_via text check (verified_via is null or verified_via in ('bank_alert', 'admin')),
  verified_by text,
  bank_credit_id uuid,
  rejection_reason text,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One live commission per booking and side; at most one payment per UPI reference.
create unique index if not exists commission_payments_one_live
  on public.commission_payments (booking_id, payer_role) where status in ('pending', 'submitted', 'verified');
create unique index if not exists commission_payments_utr_once
  on public.commission_payments (utr) where utr is not null and status in ('submitted', 'verified');
create index if not exists commission_payments_open_amount
  on public.commission_payments (amount_due) where status in ('pending', 'submitted', 'rejected', 'expired');
create index if not exists commission_payments_payer on public.commission_payments (payer_id, created_at desc);
create index if not exists commission_payments_booking on public.commission_payments (booking_id);

-- Credit alerts from ActDrive's bank account. Only trusted alerts (from a known bank sender)
-- are matched automatically; the rest are kept for an admin to look at.
create table if not exists public.bank_credits (
  id uuid primary key default gen_random_uuid(),
  amount numeric(10,2) not null,
  utr text,
  credited_at timestamptz not null default now(),
  sender text,
  source text not null default 'sms',
  trusted boolean not null default false,
  raw_text text,
  raw_hash text,
  status text not null default 'unmatched' check (status in ('unmatched', 'matched', 'ambiguous', 'ignored')),
  payment_id text,
  note text,
  created_at timestamptz not null default now()
);
create unique index if not exists bank_credits_utr_once on public.bank_credits (utr) where utr is not null;
create unique index if not exists bank_credits_raw_once on public.bank_credits (raw_hash) where utr is null and raw_hash is not null;
create index if not exists bank_credits_open_amount on public.bank_credits (amount) where status in ('unmatched', 'ambiguous');

alter table public.commission_payments enable row level security;
alter table public.bank_credits enable row level security;

drop policy if exists commission_payments_read on public.commission_payments;
create policy commission_payments_read on public.commission_payments for select to authenticated
  using (payer_id = auth.uid()::text or public.is_admin());

drop policy if exists bank_credits_admin_read on public.bank_credits;
create policy bank_credits_admin_read on public.bank_credits for select to authenticated
  using (public.is_admin());
-- Writes to both tables go only through the functions below.

alter table public.commission_payments replica identity full;
alter table public.bank_credits replica identity full;
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'commission_payments') then
    alter publication supabase_realtime add table public.commission_payments;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bank_credits') then
    alter publication supabase_realtime add table public.bank_credits;
  end if;
end $$;

-- ─── 3. Creating commissions ────────────────────────────────────────────────────────────────

create or replace function public.commission_base_fare(b public.bookings)
returns numeric
language plpgsql stable set search_path = public
as $$
begin
  return greatest(0, coalesce(nullif(b.fare_summary->>'driverBase', '')::numeric, b.driver_pay, 0));
exception when others then
  return greatest(0, coalesce(b.driver_pay, 0));
end;
$$;

-- The commission MINUS 1-99 paise, chosen so no other open or recent payment has the same
-- amount. That amount is what identifies the payment in the bank's credit alert. The payer
-- never pays more than the commission: the unique paise are taken off, not added.
create or replace function public.allocate_commission_amount(p_commission numeric)
returns numeric
language plpgsql security definer set search_path = public
as $$
declare
  v_base numeric := greatest(1, floor(coalesce(p_commission, 0)));
  v_start int := floor(random() * 99)::int;
  v_try numeric;
begin
  perform pg_advisory_xact_lock(hashtext('actdrive_commission_amount'));
  for k in 0 .. 9 loop
    for i in 0 .. 98 loop
      v_try := v_base - k - (((v_start + i) % 99) + 1) / 100.0;
      if v_try > 0 and not exists (
        select 1 from public.commission_payments
        where amount_due = v_try
          and (status in ('pending', 'submitted')
               or (status in ('rejected', 'expired') and created_at > now() - interval '2 days'))
      ) then
        return v_try;
      end if;
    end loop;
  end loop;
  raise exception 'Could not prepare a payment amount. Please try again.';
end;
$$;

-- The owner's upfront commission for a booking (created once; returns the live one if any).
create or replace function public.ensure_owner_commission(p_booking_id text)
returns public.commission_payments
language plpgsql security definer set search_path = public
as $$
declare
  b public.bookings;
  v public.commission_payments;
  s jsonb := public.payment_settings();
  v_base numeric;
  v_pct numeric := (s->>'ownerCommissionPercent')::numeric;
  v_comm numeric;
begin
  select * into b from public.bookings where id = p_booking_id;
  if not found then
    raise exception 'Booking not found.';
  end if;

  select * into v from public.commission_payments
  where booking_id = b.id and payer_role = 'owner' and status in ('pending', 'submitted', 'verified')
  order by created_at desc limit 1;
  if found then
    return v;
  end if;

  v_base := public.commission_base_fare(b);
  v_comm := greatest(1, floor(v_base * v_pct / 100));
  insert into public.commission_payments
    (booking_id, payer_id, payer_role, base_fare, commission_percent, commission_amount, amount_due, expires_at)
  values
    (b.id, b.owner_id, 'owner', v_base, v_pct, v_comm, public.allocate_commission_amount(v_comm),
     now() + make_interval(mins => (s->>'paymentWindowMinutes')::int))
  returning * into v;
  return v;
end;
$$;

-- The driver's commission, created when the ride is completed. It includes the owner's share
-- when the owner chose not to pay upfront, or when their upfront payment was never verified.
create or replace function public.create_driver_commission(p_booking_id text)
returns public.commission_payments
language plpgsql security definer set search_path = public
as $$
declare
  b public.bookings;
  v public.commission_payments;
  s jsonb := public.payment_settings();
  v_owner_paid boolean;
  v_with_owner boolean;
  v_base numeric;
  v_pct numeric;
  v_comm numeric;
begin
  select * into b from public.bookings where id = p_booking_id;
  if not found or b.driver_id is null then
    return null;
  end if;

  select * into v from public.commission_payments
  where booking_id = b.id and payer_role = 'driver' and status in ('pending', 'submitted', 'verified')
  limit 1;
  if found then
    return v;
  end if;

  v_owner_paid := exists (select 1 from public.commission_payments
                          where booking_id = b.id and payer_role = 'owner' and status = 'verified');
  -- Bookings made before this change (no option) keep the driver-only commission they were
  -- accepted under.
  v_with_owner := not v_owner_paid and coalesce(b.commission_option in ('driver_full', 'owner_upfront'), false);
  v_pct := (s->>'driverCommissionPercent')::numeric
           + case when v_with_owner then (s->>'ownerCommissionPercent')::numeric else 0 end;
  v_base := public.commission_base_fare(b);
  v_comm := floor(v_base * v_pct / 100);
  if v_comm <= 0 then
    return null;
  end if;

  insert into public.commission_payments
    (booking_id, payer_id, payer_role, base_fare, commission_percent, commission_amount, amount_due, includes_owner_share)
  values
    (b.id, b.driver_id, 'driver', v_base, v_pct, v_comm, public.allocate_commission_amount(v_comm), v_with_owner)
  returning * into v;

  perform public.notify_user(b.driver_id, b.id, 'commission_due', 'ActDrive commission due',
    'Pay ₹' || v.amount_due || ' (' || v_pct || '% commission) for ride #' || b.id
      || ' to keep accepting rides. Open Earnings and tap Pay now.',
    jsonb_build_object('paymentId', v.id, 'url', '/pay/' || v.id));
  return v;
end;
$$;

-- Bookings waiting for the owner's payment get one; leaving that state closes it.
create or replace function public.fn_booking_commission_sync()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'awaiting_payment' and (tg_op = 'INSERT' or old.status is distinct from 'awaiting_payment') then
    perform public.ensure_owner_commission(new.id);
  elsif tg_op = 'UPDATE' and old.status = 'awaiting_payment' and new.status in ('cancelled', 'expired') then
    update public.commission_payments
    set status = case when new.status = 'cancelled' then 'cancelled' else 'expired' end, updated_at = now()
    where booking_id = new.id and payer_role = 'owner' and status = 'pending';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_booking_commission_sync on public.bookings;
create trigger trg_booking_commission_sync
  after insert or update of status on public.bookings
  for each row execute function public.fn_booking_commission_sync();

-- ─── 4. Verifying payments ──────────────────────────────────────────────────────────────────

-- Marks a payment verified and moves the booking on. Only called by the matcher and by admins.
create or replace function public.apply_commission_verified(p_payment_id text, p_via text,
  p_credit_id uuid default null, p_by text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v public.commission_payments;
  c public.bank_credits;
  b public.bookings;
  v_utr text;
  v_note text;
begin
  select * into v from public.commission_payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Payment not found.');
  end if;
  if v.status = 'verified' then
    return jsonb_build_object('success', true, 'alreadyVerified', true);
  end if;
  if v.status = 'cancelled' then
    return jsonb_build_object('success', false, 'error', 'This payment was cancelled.');
  end if;

  if p_credit_id is not null then
    select * into c from public.bank_credits where id = p_credit_id for update;
  end if;

  v_utr := coalesce(v.utr, c.utr);
  if v_utr is not null and exists (select 1 from public.commission_payments
                                   where utr = v_utr and id <> v.id and status in ('submitted', 'verified')) then
    v_utr := v.utr;
  end if;

  update public.commission_payments
  set status = 'verified', verified_at = now(), verified_via = p_via, verified_by = p_by,
      bank_credit_id = coalesce(p_credit_id, bank_credit_id), utr = v_utr,
      rejection_reason = null, updated_at = now()
  where id = v.id;

  if c.id is not null then
    update public.bank_credits set status = 'matched', payment_id = v.id where id = c.id;
  end if;

  if v.payer_role = 'owner' then
    select * into b from public.bookings where id = v.booking_id for update;
    if found then
      if b.status in ('awaiting_payment', 'expired')
         and public.booking_pickup_at(b.date, b.time, b.start_datetime) > now() then
        update public.bookings set status = 'open', updated_at = now() where id = b.id;
        perform public.notify_user(b.owner_id, b.id, 'commission_verified', 'Payment received ✅ Booking confirmed',
          'We received ₹' || v.amount_due || ' for booking #' || b.id || '. Nearby drivers are being alerted now.',
          jsonb_build_object('paymentId', v.id, 'url', '/booking/' || b.id));
      elsif b.status in ('awaiting_payment', 'expired', 'cancelled') then
        if b.status = 'awaiting_payment' then
          update public.bookings set status = 'expired', updated_at = now() where id = b.id;
        end if;
        v_note := 'Payment arrived after booking #' || b.id || ' was '
          || case when b.status = 'cancelled' then 'cancelled' else 'past its pickup time' end
          || '. Refund the owner.';
        update public.commission_payments set admin_note = v_note where id = v.id;
        perform public.notify_user(b.owner_id, b.id, 'commission_verified', 'Payment received',
          'We received ₹' || v.amount_due || ' for booking #' || b.id
            || ', but the booking is no longer active. ActDrive will refund you.',
          jsonb_build_object('paymentId', v.id, 'url', '/booking/' || b.id));
      end if;
    end if;
  else
    perform public.notify_user(v.payer_id, v.booking_id, 'commission_verified', 'Commission received ✅',
      'We received your ₹' || v.amount_due || ' commission for ride #' || v.booking_id || '. Thank you!',
      jsonb_build_object('paymentId', v.id, 'url', '/earnings'));
  end if;

  return jsonb_build_object('success', true, 'verified', true, 'paymentId', v.id);
end;
$$;

-- Matches one bank credit to a payment: by the UPI reference when the payer gave it, otherwise
-- by the payment's unique amount. Anything uncertain is left for an admin.
create or replace function public.match_bank_credit(p_credit_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  c public.bank_credits;
  v public.commission_payments;
  v_count int;
begin
  select * into c from public.bank_credits where id = p_credit_id for update;
  if not found then
    return jsonb_build_object('matched', false, 'reason', 'not_found');
  end if;
  if c.status in ('matched', 'ignored') then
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
      if v.amount_due = c.amount then
        perform public.apply_commission_verified(v.id, 'bank_alert', c.id, null);
        return jsonb_build_object('matched', true, 'paymentId', v.id);
      end if;
      update public.bank_credits
      set status = 'ambiguous',
          note = 'UPI reference matches payment ' || v.id || ' but the amount differs (expected ₹' || v.amount_due || ').'
      where id = c.id;
      return jsonb_build_object('matched', false, 'reason', 'amount_mismatch', 'paymentId', v.id);
    end if;
  end if;

  -- 2. The unique amount, for a payment created before the money arrived. A payment whose payer
  --    typed a different UPI reference is not matched automatically.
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

-- Server only (the bank-credit-webhook Edge Function): stores a credit alert and matches it.
create or replace function public.record_bank_credit(p_amount numeric, p_utr text, p_credited_at timestamptz,
  p_sender text, p_raw_text text, p_source text, p_trusted boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
  v_utr text := nullif(regexp_replace(coalesce(p_utr, ''), '\s', '', 'g'), '');
  v_hash text := md5(coalesce(p_raw_text, '') || coalesce(p_sender, ''));
  v_existing public.bank_credits;
begin
  if coalesce(p_amount, 0) <= 0 then
    return jsonb_build_object('success', false, 'error', 'Missing amount.');
  end if;

  insert into public.bank_credits (amount, utr, credited_at, sender, source, trusted, raw_text, raw_hash)
  values (round(p_amount, 2), v_utr, coalesce(p_credited_at, now()), nullif(btrim(coalesce(p_sender, '')), ''),
          coalesce(nullif(p_source, ''), 'sms'), coalesce(p_trusted, false), left(p_raw_text, 2000), v_hash)
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    select * into v_existing from public.bank_credits
    where (v_utr is not null and utr = v_utr) or (v_utr is null and raw_hash = v_hash)
    limit 1;
    return jsonb_build_object('success', true, 'duplicate', true, 'creditId', v_existing.id,
                              'status', v_existing.status, 'paymentId', v_existing.payment_id);
  end if;

  return jsonb_build_object('success', true, 'creditId', v_id) || public.match_bank_credit(v_id);
end;
$$;

-- The payer reports a payment: the 12-digit UPI reference (UTR) and/or a screenshot. If the
-- bank's credit alert is already in, the payment is verified straight away.
create or replace function public.submit_commission_payment(p_payment_id text, p_utr text default null,
  p_proof_path text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  v public.commission_payments;
  c public.bank_credits;
  v_utr text := nullif(regexp_replace(coalesce(p_utr, ''), '\s', '', 'g'), '');
  v_proof text := nullif(btrim(coalesce(p_proof_path, '')), '');
  v_count int;
  v_name text;
  a record;
begin
  select * into v from public.commission_payments where id = p_payment_id for update;
  if not found or v_uid is null or v.payer_id is distinct from v_uid then
    return jsonb_build_object('success', false, 'error', 'Payment not found.');
  end if;
  if v.status = 'verified' then
    return jsonb_build_object('success', true, 'verified', true);
  end if;
  if v.status = 'cancelled' then
    return jsonb_build_object('success', false, 'error', 'This booking was cancelled, so no payment is needed.');
  end if;
  if v.status = 'expired' and v.created_at < now() - interval '2 days' then
    return jsonb_build_object('success', false, 'error', 'This payment request is too old. Please contact ActDrive support.');
  end if;
  if v_utr is null and v_proof is null then
    return jsonb_build_object('success', false, 'error', 'Enter the 12-digit UPI reference number or upload a payment screenshot.');
  end if;
  if v_utr is not null and v_utr !~ '^[0-9]{12}$' then
    return jsonb_build_object('success', false, 'error', 'The UPI reference number (UTR) has 12 digits. You''ll find it in your payment app''s transaction details.');
  end if;
  if v_proof is not null and v_proof not like 'payment-proofs/' || v_uid || '/%' then
    return jsonb_build_object('success', false, 'error', 'Upload the screenshot again.');
  end if;
  if v_utr is not null and exists (select 1 from public.commission_payments
                                   where utr = v_utr and id <> v.id and status in ('submitted', 'verified')) then
    return jsonb_build_object('success', false, 'error', 'This UPI reference number was already used for another payment.');
  end if;

  update public.commission_payments
  set status = 'submitted', utr = coalesce(v_utr, utr), proof_path = coalesce(v_proof, proof_path),
      submitted_at = now(), rejection_reason = null, updated_at = now()
  where id = v.id
  returning * into v;

  -- The bank's alert may already be here: by UPI reference first, then by the unique amount.
  if v.utr is not null then
    select * into c from public.bank_credits
    where utr = v.utr and trusted and status in ('unmatched', 'ambiguous') and amount = v.amount_due;
    if found then
      perform public.apply_commission_verified(v.id, 'bank_alert', c.id, null);
      return jsonb_build_object('success', true, 'verified', true);
    end if;
  end if;
  select count(*) into v_count from public.bank_credits
  where trusted and status = 'unmatched' and amount = v.amount_due
    and credited_at >= v.created_at - interval '10 minutes'
    and (utr is null or v.utr is null or utr = v.utr);
  if v_count = 1 then
    select * into c from public.bank_credits
    where trusted and status = 'unmatched' and amount = v.amount_due
      and credited_at >= v.created_at - interval '10 minutes'
      and (utr is null or v.utr is null or utr = v.utr);
    perform public.apply_commission_verified(v.id, 'bank_alert', c.id, null);
    return jsonb_build_object('success', true, 'verified', true);
  end if;

  v_name := coalesce((select nullif(name, '') from public.users where id = v_uid),
                     case when v.payer_role = 'owner' then 'A car owner' else 'A driver' end);
  for a in select id from public.users
           where (role = 'admin' or 'admin' = any(coalesce(roles, '{}'::text[])))
             and coalesce(account_status, 'active') = 'active' loop
    perform public.notify_user(a.id, v.booking_id, 'commission_submitted', 'Commission payment to check',
      v_name || ' reported ₹' || v.amount_due || ' for booking #' || v.booking_id
        || coalesce(' (UTR ' || v.utr || ')', ' (screenshot)') || '. No matching bank alert yet.',
      jsonb_build_object('paymentId', v.id, 'url', '/admin/payments'));
  end loop;

  return jsonb_build_object('success', true, 'submitted', true);
end;
$$;

-- Admin decision on a payment that was not matched automatically. Approving can link the bank
-- credit it belongs to.
create or replace function public.admin_review_commission_payment(p_payment_id text, p_approve boolean,
  p_reason text default null, p_credit_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v public.commission_payments;
  c public.bank_credits;
  v_reason text := coalesce(nullif(btrim(p_reason), ''), 'We could not find this payment in our bank account');
begin
  if not public.is_admin() then
    raise exception 'Only an ActDrive admin can do this.' using errcode = '42501';
  end if;

  select * into v from public.commission_payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Payment not found.');
  end if;

  if p_approve then
    if v.status not in ('pending', 'submitted', 'rejected', 'expired') then
      return jsonb_build_object('success', v.status = 'verified', 'error', 'This payment is ' || v.status || '.');
    end if;
    if p_credit_id is not null then
      select * into c from public.bank_credits where id = p_credit_id;
      if not found or c.status not in ('unmatched', 'ambiguous') then
        return jsonb_build_object('success', false, 'error', 'That bank credit is already linked or ignored.');
      end if;
    end if;
    return public.apply_commission_verified(v.id, 'admin', p_credit_id, auth.uid()::text);
  end if;

  if v.status not in ('pending', 'submitted') then
    return jsonb_build_object('success', false, 'error', 'Only a payment waiting for verification can be rejected.');
  end if;
  update public.commission_payments
  set status = 'rejected', rejection_reason = v_reason, verified_by = auth.uid()::text, updated_at = now()
  where id = v.id;

  perform public.notify_user(v.payer_id, v.booking_id, 'commission_rejected', 'Payment not verified',
    v_reason || ' (₹' || v.amount_due || ' for booking #' || v.booking_id || '). '
      || case when v.payer_role = 'owner'
              then 'Your booking is not confirmed yet. Check the UPI reference number and submit it again.'
              else 'Please check the UPI reference number and submit it again to keep accepting rides.' end,
    jsonb_build_object('paymentId', v.id, 'url', '/pay/' || v.id));
  return jsonb_build_object('success', true, 'rejected', true);
end;
$$;

create or replace function public.admin_ignore_bank_credit(p_credit_id uuid, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an ActDrive admin can do this.' using errcode = '42501';
  end if;
  update public.bank_credits
  set status = 'ignored', note = coalesce(nullif(btrim(p_note), ''), note)
  where id = p_credit_id and status in ('unmatched', 'ambiguous');
  return jsonb_build_object('success', found);
end;
$$;

-- The owner gives up on paying upfront: the booking opens now and the driver pays both shares.
create or replace function public.owner_switch_to_driver_pays(p_booking_id text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  b public.bookings;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or v_uid is null or b.owner_id is distinct from v_uid then
    return jsonb_build_object('success', false, 'error', 'Booking not found.');
  end if;
  if b.status <> 'awaiting_payment' then
    return jsonb_build_object('success', false, 'error', 'This booking is no longer waiting for payment.');
  end if;
  if exists (select 1 from public.commission_payments
             where booking_id = b.id and payer_role = 'owner' and status in ('submitted', 'verified')) then
    return jsonb_build_object('success', false, 'error', 'Your payment is already being verified. Please wait for it.');
  end if;
  if public.booking_pickup_at(b.date, b.time, b.start_datetime) <= now() then
    return jsonb_build_object('success', false, 'error', 'The pickup time has passed. Please make a new booking.');
  end if;

  update public.commission_payments set status = 'cancelled', updated_at = now()
  where booking_id = b.id and payer_role = 'owner' and status in ('pending', 'rejected');
  update public.bookings set commission_option = 'driver_full', status = 'open', updated_at = now() where id = b.id;
  return jsonb_build_object('success', true, 'status', 'open');
end;
$$;

-- What a driver owes before they can accept their next ride. A payment they have reported
-- (submitted) does not block them while it is checked; a rejected one does.
create or replace function public.driver_commission_due(p_driver_id text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_total numeric;
  v_count int;
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated')
     and p_driver_id is distinct from auth.uid()::text and not public.is_admin() then
    raise exception 'You can only check your own commission.' using errcode = '42501';
  end if;
  select coalesce(sum(amount_due), 0), count(*) into v_total, v_count
  from public.commission_payments
  where payer_id = p_driver_id and payer_role = 'driver' and status in ('pending', 'rejected');
  return jsonb_build_object('ok', v_total <= 0, 'outstanding', v_total, 'count', v_count);
end;
$$;

-- Kept for older app builds: same answer, from the commission table.
CREATE OR REPLACE FUNCTION public.check_driver_platform_fee_clearance(p_driver_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v jsonb := public.driver_commission_due(p_driver_id);
BEGIN
  RETURN jsonb_build_object('ok', (v->>'ok')::boolean, 'outstandingFees', (v->>'outstanding')::numeric,
                            'pendingCount', (v->>'count')::int);
END;
$function$;

-- Every minute: an owner's payment window closes without a reported payment, or the pickup
-- time passes while still unpaid. The booking is not confirmed in either case.
create or replace function public.expire_commission_payments()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  v_count int := 0;
begin
  perform set_config('actdrive.in_rpc', 'true', true);

  for r in
    select cp.id, cp.booking_id, cp.payer_id, cp.amount_due
    from public.commission_payments cp
    where cp.payer_role = 'owner' and cp.status = 'pending' and cp.expires_at < now()
    for update skip locked
  loop
    update public.commission_payments set status = 'expired', updated_at = now() where id = r.id;
    update public.bookings set status = 'expired', updated_at = now()
    where id = r.booking_id and status = 'awaiting_payment';
    if found then
      perform public.notify_user(r.payer_id, r.booking_id, 'commission_expired', 'Booking not confirmed',
        'We did not receive ₹' || r.amount_due || ' for booking #' || r.booking_id
          || ' in time, so it was not sent to drivers. Already paid? Open the booking and enter the UPI reference number.',
        jsonb_build_object('paymentId', r.id, 'url', '/pay/' || r.id));
    end if;
    v_count := v_count + 1;
  end loop;

  update public.bookings set status = 'expired', updated_at = now()
  where status = 'awaiting_payment' and public.booking_pickup_at(date, time, start_datetime) <= now();
  return v_count;
exception when others then
  raise warning 'expire_commission_payments: %', sqlerrm;
  return v_count;
end;
$$;

-- ─── 5. Changes to existing functions ───────────────────────────────────────────────────────

-- create_booking: the owner's commission choice sets the starting state. Owners always pay the
-- fare to the driver directly now, so payment_mode is always 'mode_b_cash'.
create or replace function public.create_booking(p_booking jsonb, p_private jsonb default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  v_user public.users;
  v_id text;
  v_data jsonb;
  v_cols text;
  v_option text := case when p_booking->>'commission_option' = 'owner_upfront' then 'owner_upfront' else 'driver_full' end;
begin
  if v_uid is null then
    raise exception 'Please sign in again to book a driver.' using errcode = '42501';
  end if;
  select * into v_user from public.users where id = v_uid;
  if not found then
    raise exception 'Your profile was not found. Please sign in again.' using errcode = '42501';
  end if;
  if coalesce(v_user.account_status, 'active') <> 'active' then
    raise exception 'Your account is suspended. Please contact ActDrive support.' using errcode = '42501';
  end if;
  if v_user.role <> 'owner' and not ('owner' = any(coalesce(v_user.roles, '{}'::text[]))) and not public.is_admin() then
    raise exception 'Only car owners can create bookings.' using errcode = '42501';
  end if;
  if v_option = 'owner_upfront' and public.payment_settings()->>'upiId' = '' then
    raise exception 'Paying the commission online is not available right now. Choose "Pay the driver after the ride".';
  end if;

  v_id := nextval('public.booking_number_seq')::text;
  v_data := coalesce(p_booking, '{}'::jsonb) - array[
      'id', 'owner_id', 'status', 'driver_id', 'driver_name', 'driver_phone', 'rating',
      'excluded_driver_ids', 'reopened_from_driver', 'reopened_at',
      'cancel_reason', 'cancelled_at', 'cancelled_by', 'cancelled_by_id', 'escalation_level',
      'driver_arrived_at', 'driver_arrived_lat', 'driver_arrived_lng',
      'start_otp_attempts', 'start_otp_expires_at', 'end_otp_attempts', 'end_otp_expires_at',
      'trip_started_at', 'trip_started_lat', 'trip_started_lng',
      'trip_completed_at', 'trip_completed_lat', 'trip_completed_lng',
      'last_modified_by_owner_at', 'last_modified_changes',
      'payment_status', 'paid_amount', 'refund_amount', 'extensions', 'is_extended',
      'commission_option', 'payment_mode', 'created_at', 'updated_at']
    || jsonb_build_object(
      'id', v_id,
      'owner_id', v_uid,
      'owner_name', coalesce(nullif(p_booking->>'owner_name', ''), nullif(v_user.name, ''), 'Car owner'),
      'status', case when v_option = 'owner_upfront' then 'awaiting_payment' else 'open' end,
      'commission_option', v_option,
      'payment_mode', 'mode_b_cash',
      'payment_status', 'pending',
      'created_at', now(),
      'updated_at', now());

  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_cols
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'bookings' and v_data ? c.column_name;

  execute format('insert into public.bookings (%s) select %s from jsonb_populate_record(null::public.bookings, $1)',
                 v_cols, v_cols)
  using v_data;

  if p_private is not null then
    insert into public.bookings_private (booking_id, pickup_address, dropoff_address, owner_phone, landmark)
    values (v_id,
            coalesce(p_private->>'pickup_address', ''),
            coalesce(p_private->>'dropoff_address', ''),
            coalesce(nullif(p_private->>'owner_phone', ''), v_user.phone, ''),
            coalesce(p_private->>'landmark', ''));
  end if;

  return v_id;
end;
$$;

-- Booking guard: as before, plus: an owner can cancel a booking that is waiting for payment,
-- can't change the commission choice directly, and a booking whose upfront commission is not
-- verified goes back to waiting for payment instead of reopening to drivers.
create or replace function public.fn_guard_booking_update()
returns trigger
language plpgsql set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  i int;
begin
  if current_user not in ('authenticated', 'anon') or public.is_admin() then
    return new;
  end if;
  if v_uid is null then
    raise exception 'Please sign in again.' using errcode = '42501';
  end if;

  -- The car owner: may edit, reschedule, boost, reopen or cancel their booking, and rate the
  -- driver once the ride is complete. Ride progress and payments are not theirs to set.
  if v_uid = old.owner_id then
    if new.status is distinct from old.status and not (
         (new.status = 'cancelled' and old.status in
            ('awaiting_payment', 'open', 'booked', 'confirmed', 'expired', 'cancel_requested', 'driver_arrived', 'start_pending'))
      or (new.status = 'open' and old.status in ('open', 'booked', 'confirmed', 'expired', 'cancelled'))
    ) then
      raise exception 'You can''t move this ride to "%" yourself.', new.status using errcode = '42501';
    end if;

    new.commission_option := old.commission_option;
    if new.status = 'open' and old.status is distinct from 'open' and old.commission_option = 'owner_upfront'
       and not exists (select 1 from public.commission_payments cp
                       where cp.booking_id = old.id and cp.payer_role = 'owner' and cp.status = 'verified') then
      new.status := 'awaiting_payment';
    end if;

    if new.driver_id is distinct from old.driver_id and new.driver_id is not null then
      raise exception 'Drivers are assigned when they accept the ride.' using errcode = '42501';
    end if;
    if new.status in ('open', 'awaiting_payment') then
      new.driver_id := null;
    end if;
    if new.driver_id is null then
      new.driver_name := null;
      new.driver_phone := null;
    else
      new.driver_name := old.driver_name;
      new.driver_phone := old.driver_phone;
    end if;

    if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
      new.cancelled_by := 'owner';
      new.cancelled_by_id := v_uid;
      new.cancelled_at := coalesce(new.cancelled_at, now());
    else
      if new.cancelled_by is not null then new.cancelled_by := old.cancelled_by; end if;
      if new.cancelled_by_id is not null then new.cancelled_by_id := old.cancelled_by_id; end if;
    end if;

    if old.status <> 'completed' or old.rating is not null or new.rating not between 1 and 5 then
      new.rating := old.rating;
    end if;

    new.id := old.id;
    new.owner_id := old.owner_id;
    new.owner_name := old.owner_name;
    new.created_at := old.created_at;
    new.excluded_driver_ids := old.excluded_driver_ids;
    new.reopened_from_driver := old.reopened_from_driver;
    new.driver_arrived_at := old.driver_arrived_at;
    new.driver_arrived_lat := old.driver_arrived_lat;
    new.driver_arrived_lng := old.driver_arrived_lng;
    new.start_otp_attempts := old.start_otp_attempts;
    new.start_otp_expires_at := old.start_otp_expires_at;
    new.end_otp_attempts := old.end_otp_attempts;
    new.end_otp_expires_at := old.end_otp_expires_at;
    new.trip_started_at := old.trip_started_at;
    new.trip_started_lat := old.trip_started_lat;
    new.trip_started_lng := old.trip_started_lng;
    new.trip_completed_at := old.trip_completed_at;
    new.trip_completed_lat := old.trip_completed_lat;
    new.trip_completed_lng := old.trip_completed_lng;
    new.payment_mode := old.payment_mode;
    new.payment_status := old.payment_status;
    new.paid_amount := old.paid_amount;
    new.refund_amount := old.refund_amount;
    new.owner_fee := old.owner_fee;
    new.driver_fee := old.driver_fee;
    new.gst_amount := old.gst_amount;
    return new;
  end if;

  -- The assigned driver: may only acknowledge an extension. Arrival, OTPs, completion and
  -- cancellation go through the ride functions, which check the rules.
  if v_uid = old.driver_id then
    if (to_jsonb(new) - array['extensions', 'updated_at']) is distinct from (to_jsonb(old) - array['extensions', 'updated_at']) then
      raise exception 'Use the ride buttons in the app to update this ride.' using errcode = '42501';
    end if;
    if new.extensions is distinct from old.extensions then
      if jsonb_typeof(new.extensions) is distinct from 'array'
         or jsonb_array_length(new.extensions) <> jsonb_array_length(coalesce(old.extensions, '[]'::jsonb)) then
        raise exception 'Only the owner can change trip extensions.' using errcode = '42501';
      end if;
      for i in 0 .. jsonb_array_length(new.extensions) - 1 loop
        if ((new.extensions->i) - 'acknowledgedByDriver') is distinct from ((old.extensions->i) - 'acknowledgedByDriver') then
          raise exception 'Only the owner can change trip extensions.' using errcode = '42501';
        end if;
      end loop;
    end if;
    return new;
  end if;

  raise exception 'You can''t change this booking.' using errcode = '42501';
end;
$$;

-- accept_booking: a driver with an unpaid (or rejected) commission can't take the next ride.
CREATE OR REPLACE FUNCTION public.accept_booking(p_booking_id text, p_driver_id text, p_driver_name text, p_driver_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_booking RECORD;
  v_caller TEXT := auth.uid()::TEXT;
  v_due NUMERIC;
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Please sign in again to accept rides.' USING ERRCODE = '42501';
  END IF;
  p_driver_id := v_caller;
  IF EXISTS (SELECT 1 FROM public.bookings WHERE id = p_booking_id AND owner_id = v_caller) THEN
    RAISE EXCEPTION 'You can''t accept your own booking.';
  END IF;
  p_driver_name := COALESCE((SELECT NULLIF(name, '') FROM public.users WHERE id = v_caller), p_driver_name);
  p_driver_phone := COALESCE((SELECT NULLIF(phone, '') FROM public.users WHERE id = v_caller), p_driver_phone);

  SELECT COALESCE(SUM(amount_due), 0) INTO v_due
  FROM public.commission_payments
  WHERE payer_id = v_caller AND payer_role = 'driver' AND status IN ('pending', 'rejected');
  IF v_due > 0 THEN
    RAISE EXCEPTION 'Pay your ActDrive commission of ₹% (Earnings → Pay now) before accepting your next ride.', v_due;
  END IF;

  -- Lock row FOR UPDATE to avoid race conditions
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  IF v_booking.status != 'open' THEN
    RAISE EXCEPTION 'Booking #% is no longer open (status: %)', p_booking_id, v_booking.status;
  END IF;

  -- Enforce: Excluded driver cannot accept
  IF v_booking.excluded_driver_ids IS NOT NULL AND v_caller = ANY(v_booking.excluded_driver_ids) THEN
    RAISE EXCEPTION 'You cannot accept this trip because you previously cancelled it.';
  END IF;

  -- Only approved, active drivers can accept, and never after the pickup time.
  IF NOT EXISTS (
    SELECT 1 FROM public.drivers d
    WHERE d.id = p_driver_id AND d.approved IS TRUE AND d.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Your driver account is not approved to accept rides yet.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = p_driver_id AND COALESCE(u.account_status, 'active') <> 'active'
  ) THEN
    RAISE EXCEPTION 'Your account is suspended. Please contact ActDrive support.';
  END IF;

  IF public.booking_pickup_at(v_booking.date, v_booking.time, v_booking.start_datetime) <= now() THEN
    RAISE EXCEPTION 'This ride has already expired as the scheduled pickup time has passed.';
  END IF;

  UPDATE public.bookings
  SET
    status = 'booked',
    driver_id = p_driver_id,
    driver_name = p_driver_name,
    driver_phone = p_driver_phone,
    updated_at = v_now
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'booked'
  );
END;
$function$;

-- verify_complete_otp: completing the ride creates the driver's commission (3%, or 6% when the
-- owner did not pay upfront). No wallet credits: the owner pays the fare to the driver directly.
create or replace function public.verify_complete_otp(p_booking_id text, p_entered_otp text,
  p_lat double precision default null, p_lng double precision default null, p_settlement jsonb default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  b public.bookings;
  v_otp public.booking_otps;
  v_left int;
  v_fs jsonb;
  v_pay public.commission_payments;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Booking not found.');
  end if;
  if v_uid is null or b.driver_id is distinct from v_uid then
    return jsonb_build_object('success', false, 'error', 'Only the assigned driver can do this.');
  end if;
  if b.status = 'completed' then
    return jsonb_build_object('success', true, 'alreadyCompleted', true);
  end if;
  if b.status <> 'complete_pending' then
    return jsonb_build_object('success', false, 'error', 'Request the End OTP first.');
  end if;
  if b.end_otp_expires_at is not null and b.end_otp_expires_at < now() then
    return jsonb_build_object('success', false, 'error', 'This End OTP request has expired. Request a new one.');
  end if;
  if coalesce(b.end_otp_attempts, 0) >= 5 then
    return jsonb_build_object('success', false, 'error', 'Too many wrong attempts. Request a new End OTP.');
  end if;

  select * into v_otp from public.booking_otps where booking_id = b.id;
  if v_otp.end_otp is null or btrim(coalesce(p_entered_otp, '')) <> v_otp.end_otp then
    update public.bookings set end_otp_attempts = coalesce(end_otp_attempts, 0) + 1 where id = b.id;
    v_left := 4 - coalesce(b.end_otp_attempts, 0);
    return jsonb_build_object('success', false, 'attemptsLeft', v_left,
      'error', case when v_left > 0 then format('Wrong End OTP. %s attempt(s) left. Please check with the car owner.', v_left)
                    else 'Too many wrong attempts. Request a new End OTP.' end);
  end if;

  v_fs := coalesce(b.fare_summary, '{}'::jsonb);
  update public.bookings
  set status = 'completed',
      trip_completed_at = now(),
      trip_completed_lat = p_lat,
      trip_completed_lng = p_lng,
      fare_summary = jsonb_set(
        jsonb_set(v_fs, '{otp}', coalesce(v_fs->'otp', '{}'::jsonb)
          || jsonb_build_object('completeOtpVerified', true, 'completeOtpVerifiedAt', now())),
        '{paymentSettlement}',
        coalesce(p_settlement, jsonb_build_object('method', 'cash', 'amount', 0))
          || jsonb_build_object('collectedAt', now())),
      updated_at = now()
  where id = b.id;

  v_pay := public.create_driver_commission(b.id);

  perform public.notify_user(b.owner_id, b.id, 'ride_completed', 'Ride completed ✅',
    'Ride #' || b.id || ' is complete. Thank you for using ActDrive!', jsonb_build_object('url', '/booking/' || b.id));

  return jsonb_build_object('success', true,
    'platformFee', coalesce(v_pay.amount_due, 0),
    'commissionPaymentId', v_pay.id,
    'commissionPercent', v_pay.commission_percent);
end;
$$;

-- Ride alerts: a booking that just got its upfront payment verified is a new ride for drivers,
-- not a reopened one.
do $$
declare
  d text := pg_get_functiondef('public.fn_booking_lifecycle_notify()'::regprocedure);
  a text := 'when tg_op = ''UPDATE'' then ''ride_reopened''';
  t text := 'when tg_op = ''UPDATE'' then ''Ride available again in ''';
begin
  if position('awaiting_payment' in d) > 0 then
    return;
  end if;
  if position(a in d) = 0 or position(t in d) = 0 then
    raise exception 'fn_booking_lifecycle_notify has changed; update this patch.';
  end if;
  d := replace(d, a, 'when tg_op = ''UPDATE'' and v_old is distinct from ''awaiting_payment'' then ''ride_reopened''');
  d := replace(d, t, 'when tg_op = ''UPDATE'' and v_old is distinct from ''awaiting_payment'' then ''Ride available again in ''');
  execute d;
end $$;

-- ─── 6. Unpaid platform fees from the old system become driver commissions ──────────────────

insert into public.commission_payments
  (id, booking_id, payer_id, payer_role, base_fare, commission_percent, commission_amount, amount_due,
   status, utr, submitted_at, created_at, updated_at)
select 'cpay_legacy_' || f.id, f.booking_id, f.driver_id, 'driver', 0, coalesce(f.fee_percent, 3), f.amount, f.amount,
       case when f.status = 'submitted' then 'submitted' else 'pending' end,
       case when f.status = 'submitted' and f.gateway_payment_id ~ '^[0-9]{12}$' then f.gateway_payment_id end,
       case when f.status = 'submitted' then f.updated_at end,
       f.created_at, now()
from public.platform_fee_payments f
where f.status in ('pending', 'failed', 'submitted') and f.amount > 0
on conflict do nothing;

-- ─── 7. Privileges, schedule, storage ───────────────────────────────────────────────────────

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('payment_settings', 'commission_base_fare', 'allocate_commission_amount',
                        'ensure_owner_commission', 'create_driver_commission', 'fn_booking_commission_sync',
                        'apply_commission_verified', 'match_bank_credit', 'record_bank_credit',
                        'submit_commission_payment', 'admin_review_commission_payment', 'admin_ignore_bank_credit',
                        'owner_switch_to_driver_pays', 'driver_commission_due', 'expire_commission_payments',
                        'check_driver_platform_fee_clearance', 'create_booking', 'accept_booking',
                        'verify_complete_otp')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('submit_commission_payment', 'admin_review_commission_payment', 'admin_ignore_bank_credit',
                     'owner_switch_to_driver_pays', 'driver_commission_due', 'check_driver_platform_fee_clearance',
                     'create_booking', 'accept_booking', 'verify_complete_otp') then
      execute format('grant execute on function %s to authenticated', f.sig);
    else
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;

select cron.schedule('actdrive-expire-commission-payments', '* * * * *', 'select public.expire_commission_payments()');

-- Payment screenshots: payment-proofs/{uid}/..., readable by the payer and admins (the existing
-- read policy already covers both).
drop policy if exists documents_upload_own on storage.objects;
drop policy if exists documents_update_own on storage.objects;
create policy documents_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'documents'
              and (storage.foldername(name))[1] in ('driver-docs', 'profile-photos', 'avatars', 'payment-proofs')
              and (storage.foldername(name))[2] = auth.uid()::text);
create policy documents_update_own on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[2] = auth.uid()::text)
  with check (bucket_id = 'documents'
              and (storage.foldername(name))[1] in ('driver-docs', 'profile-photos', 'avatars', 'payment-proofs')
              and (storage.foldername(name))[2] = auth.uid()::text);

commit;
