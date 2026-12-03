-- ActDrive baseline schema, generated read-only from the live database's catalog by
-- scripts/schema-export.sql. Apply to an empty Supabase project, then run the steps in
-- supabase/migrations/20261203120000_reliable_booking_notifications.sql that are not schema
-- (extensions pg_net/pg_cron, cron jobs, Vault secrets).
begin;

create table public.audit_logs (
  id uuid default gen_random_uuid() not null,
  admin_uid text not null,
  admin_name_or_email text not null,
  action text not null,
  target_uid text,
  details jsonb,
  "timestamp" timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.bookings (
  id text default (gen_random_uuid())::text not null,
  owner_id text not null,
  owner_name text not null,
  driver_id text,
  driver_name text,
  driver_phone text,
  city text not null,
  state text,
  trip_type text not null,
  sub_trip_mode text default 'one_way'::text,
  duration_days integer default 1,
  duration_hours numeric default 2,
  pickup jsonb not null,
  drop_location jsonb,
  start_datetime text not null,
  end_datetime text,
  date text not null,
  "time" text not null,
  car jsonb not null,
  pickup_area text not null,
  dropoff_area text not null,
  car_type text not null,
  transmission text not null,
  board_type text,
  days integer default 1,
  rate_per_day numeric,
  total_pay numeric,
  price numeric not null,
  driver_pay numeric not null,
  fare_summary jsonb,
  meals_acknowledged boolean default false,
  return_transport_acknowledged boolean default false,
  shelter_note_shown boolean default false,
  overtime_rule_applied text,
  notes text default ''::text,
  status text default 'open'::text not null,
  extensions jsonb default '[]'::jsonb,
  is_extended boolean default false,
  rating numeric,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  is_urgent boolean default false,
  priority text default 'normal'::text,
  reopened_at timestamp with time zone,
  reopened_from_driver text,
  excluded_driver_ids text[] default '{}'::text[],
  cancel_reason text,
  cancelled_at timestamp with time zone,
  cancelled_by text,
  cancelled_by_id text,
  drop_city text,
  escalation_level integer,
  estimated_end_datetime text,
  driver_arrived_at timestamp with time zone,
  driver_arrived_lat double precision,
  driver_arrived_lng double precision,
  start_otp_attempts integer default 0,
  start_otp_expires_at timestamp with time zone,
  end_otp_attempts integer default 0,
  end_otp_expires_at timestamp with time zone,
  trip_started_at timestamp with time zone,
  trip_started_lat double precision,
  trip_started_lng double precision,
  trip_completed_at timestamp with time zone,
  trip_completed_lat double precision,
  trip_completed_lng double precision,
  last_modified_by_owner_at timestamp with time zone,
  last_modified_changes jsonb,
  payment_mode text,
  payment_status text,
  paid_amount numeric,
  owner_fee numeric,
  driver_fee numeric,
  gst_amount numeric,
  refund_amount numeric
);

create table public.bookings_private (
  booking_id text not null,
  pickup_address text not null,
  dropoff_address text not null,
  owner_phone text not null,
  landmark text default ''::text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.cancel_requests (
  id uuid default gen_random_uuid() not null,
  booking_id text not null,
  driver_id text not null,
  owner_id text not null,
  reason text not null,
  status text default 'pending'::text not null,
  requested_at timestamp with time zone default timezone('utc'::text, now()) not null,
  respond_by timestamp with time zone not null,
  decided_at timestamp with time zone,
  decided_by text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.config (
  key text not null,
  value jsonb not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_by text,
  updated_by_name text
);

create table public.driver_wallets (
  driver_id text not null,
  balance numeric(10,2) default 0.00 not null,
  dues numeric(10,2) default 0.00 not null,
  outstanding_fees numeric(10,2) default 0.00 not null,
  total_credits numeric(10,2) default 0.00 not null,
  total_debits numeric(10,2) default 0.00 not null,
  updated_at timestamp with time zone default now()
);

create table public.drivers (
  id text not null,
  user_id text,
  status text default 'draft'::text,
  approved boolean default false,
  online boolean default false,
  rating numeric default 5.0,
  total_rides integer default 0,
  licence_number text,
  licence_photo_url text,
  id_photo_url text,
  personal jsonb,
  identity jsonb,
  licence jsonb,
  has_vehicle boolean default false,
  vehicle jsonb,
  payout jsonb,
  documents jsonb default '{}'::jsonb,
  dpdp_consent_given boolean default true,
  dpdp_consent_timestamp timestamp with time zone,
  submitted_at timestamp with time zone,
  reviewed_at timestamp with time zone,
  reviewed_by text,
  rejection_reason text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  city text,
  also_serves_cities text[] default ARRAY[]::text[],
  current_city text,
  current_city_updated_at timestamp with time zone,
  home_city_updated_at timestamp with time zone,
  whatsapp_opt_in boolean default true,
  sms_opt_in boolean default true,
  sandbox_joined boolean default false
);

create table public.notification_dispatches (
  booking_id text not null,
  user_id text not null,
  event_key text not null,
  created_at timestamp with time zone default now() not null
);

create table public.notifications (
  id text default (gen_random_uuid())::text not null,
  user_id text not null,
  title text not null,
  message text not null,
  type text not null,
  booking_id text,
  read boolean default false,
  data jsonb default '{}'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.platform_fee_payments (
  id text not null,
  driver_id text not null,
  booking_id text not null,
  amount numeric(10,2) not null,
  fee_percent numeric(5,2) default 3.00 not null,
  status text default 'pending'::text not null,
  payment_gateway text,
  gateway_order_id text,
  gateway_payment_id text,
  idempotency_key text,
  failure_reason text,
  paid_at timestamp with time zone,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

create table public.push_subscriptions (
  endpoint text not null,
  user_id text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  last_success_at timestamp with time zone,
  failure_count integer default 0 not null
);

create table public.support_tickets (
  id text not null,
  user_id text not null,
  user_role text default 'owner'::text not null,
  user_name text default ''::text not null,
  user_phone text default ''::text not null,
  booking_id text,
  subject text not null,
  message text not null,
  status text default 'open'::text not null,
  admin_response text,
  resolved_by text,
  resolved_at timestamp with time zone,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

create table public.users (
  id text not null,
  name text default ''::text not null,
  phone text default ''::text not null,
  email text,
  avatar_url text,
  role text default 'owner'::text not null,
  roles text[] default ARRAY['owner'::text],
  city text default ''::text,
  state text default ''::text,
  saved_cars jsonb default '[]'::jsonb,
  business_details jsonb,
  settings jsonb default '{}'::jsonb,
  dpdp_consent_given boolean default true,
  dpdp_consent_timestamp timestamp with time zone default timezone('utc'::text, now()),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  last_login_at timestamp with time zone default timezone('utc'::text, now()) not null,
  also_serves_cities text[] default ARRAY[]::text[],
  current_city text,
  current_city_updated_at timestamp with time zone,
  home_city_updated_at timestamp with time zone,
  whatsapp_opt_in boolean default true,
  sms_opt_in boolean default true,
  sandbox_joined boolean default false,
  account_status text default 'active'::text not null,
  suspended_reason text,
  suspended_at timestamp with time zone,
  address text,
  gender text,
  emergency_phone text,
  profile_completed boolean default false not null
);

create table public.wallet_transactions (
  id text not null,
  driver_id text not null,
  booking_id text,
  amount numeric(10,2) not null,
  type text not null,
  status text default 'completed'::text not null,
  reason text not null,
  payment_reference text,
  created_at timestamp with time zone default now()
);

alter table public.audit_logs add constraint audit_logs_pkey PRIMARY KEY (id);

alter table public.bookings add constraint bookings_pkey PRIMARY KEY (id);

alter table public.bookings add constraint bookings_priority_check CHECK ((priority = ANY (ARRAY['normal'::text, 'high'::text, 'urgent'::text])));

alter table public.bookings_private add constraint bookings_private_pkey PRIMARY KEY (booking_id);

alter table public.cancel_requests add constraint cancel_requests_pkey PRIMARY KEY (id);

alter table public.cancel_requests add constraint cancel_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'escalated'::text, 'expired'::text])));

alter table public.config add constraint config_pkey PRIMARY KEY (key);

alter table public.driver_wallets add constraint driver_wallets_pkey PRIMARY KEY (driver_id);

alter table public.drivers add constraint drivers_pkey PRIMARY KEY (id);

alter table public.notification_dispatches add constraint notification_dispatches_pkey PRIMARY KEY (booking_id, user_id, event_key);

alter table public.notifications add constraint notifications_pkey PRIMARY KEY (id);

alter table public.platform_fee_payments add constraint platform_fee_payments_booking_id_key UNIQUE (booking_id);

alter table public.platform_fee_payments add constraint platform_fee_payments_idempotency_key_key UNIQUE (idempotency_key);

alter table public.platform_fee_payments add constraint platform_fee_payments_pkey PRIMARY KEY (id);

alter table public.platform_fee_payments add constraint platform_fee_payments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text])));

alter table public.push_subscriptions add constraint push_subscriptions_pkey PRIMARY KEY (endpoint);

alter table public.support_tickets add constraint support_tickets_pkey PRIMARY KEY (id);

alter table public.support_tickets add constraint support_tickets_status_check CHECK ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'resolved'::text])));

alter table public.users add constraint users_pkey PRIMARY KEY (id);

alter table public.wallet_transactions add constraint wallet_transactions_pkey PRIMARY KEY (id);

alter table public.wallet_transactions add constraint wallet_transactions_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'pending'::text, 'failed'::text])));

alter table public.wallet_transactions add constraint wallet_transactions_type_check CHECK ((type = ANY (ARRAY['credit'::text, 'debit'::text, 'fee_due'::text, 'fee_paid'::text])));

alter table public.bookings_private add constraint bookings_private_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE;

alter table public.cancel_requests add constraint cancel_requests_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX idx_cancel_requests_active_booking ON public.cancel_requests USING btree (booking_id) WHERE (status = ANY (ARRAY['pending'::text, 'escalated'::text]));

CREATE UNIQUE INDEX idx_users_phone_unique ON public.users USING btree (phone) WHERE ((phone IS NOT NULL) AND (btrim(phone) <> ''::text));

CREATE INDEX push_subscriptions_user_id_idx ON public.push_subscriptions USING btree (user_id);

CREATE OR REPLACE FUNCTION public.accept_booking(p_booking_id text, p_driver_id text, p_driver_name text, p_driver_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_booking RECORD;
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_driver_id);
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
BEGIN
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
$function$
;

CREATE OR REPLACE FUNCTION public.actdrive_call_function(p_function text, p_body jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'actdrive_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'actdrive_push_secret';
  if v_url is null or v_secret is null then
    raise warning 'actdrive_call_function: Vault secrets missing, % not called', p_function;
    return;
  end if;

  perform net.http_post(
    url := v_url || '/' || p_function,
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-actdrive-secret', v_secret),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'actdrive_call_function(%) failed: %', p_function, sqlerrm;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_adjust_driver_wallet(p_driver_id text, p_amount numeric, p_action text, p_reason text, p_admin_uid text, p_admin_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_amt NUMERIC(10,2);
  v_wallet JSONB;
BEGIN
  v_amt := GREATEST(0, ROUND(COALESCE(p_amount, 0), 2));

  IF p_action = 'waive_fees' THEN
    UPDATE public.platform_fee_payments
    SET
      status = 'paid',
      payment_gateway = 'admin_waiver',
      gateway_payment_id = 'WAIVED_BY_' || COALESCE(NULLIF(trim(p_admin_uid), ''), 'ADMIN'),
      paid_at = now(),
      updated_at = now()
    WHERE driver_id = p_driver_id AND status IN ('pending', 'failed');

    UPDATE public.wallet_transactions
    SET status = 'completed', payment_reference = 'ADMIN_WAIVER'
    WHERE driver_id = p_driver_id AND type = 'fee_due' AND status = 'pending';
  ELSIF p_action IN ('credit', 'debit') AND v_amt > 0 THEN
    INSERT INTO public.wallet_transactions (
      id, driver_id, amount, type, status, reason, payment_reference, created_at
    ) VALUES (
      'txn_adm_' || replace(gen_random_uuid()::TEXT, '-', ''),
      p_driver_id,
      v_amt,
      p_action,
      'completed',
      COALESCE(NULLIF(trim(p_reason), ''), 'Admin wallet adjustment'),
      'ADMIN_' || COALESCE(NULLIF(trim(p_admin_uid), ''), 'ADMIN'),
      now()
    );
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'Invalid adjustment action or amount.');
  END IF;

  v_wallet := public.recompute_driver_wallet(p_driver_id);

  INSERT INTO public.audit_logs (
    admin_uid, admin_name_or_email, action, target_uid, details, "timestamp"
  ) VALUES (
    COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    COALESCE(NULLIF(trim(p_admin_name), ''), 'Admin'),
    'WALLET_' || upper(p_action),
    p_driver_id,
    jsonb_build_object('amount', v_amt, 'reason', COALESCE(p_reason, '')),
    now()
  );

  RETURN jsonb_build_object('success', true, 'wallet', v_wallet);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_broadcast_notification(p_audience text, p_city text, p_title text, p_body text, p_admin_uid text, p_admin_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_count INTEGER := 0;
  v_user RECORD;
BEGIN
  FOR v_user IN
    SELECT id FROM public.users
    WHERE (
      (p_audience = 'all_users' AND role IN ('owner', 'driver'))
      OR (p_audience = 'all_drivers' AND role = 'driver')
      OR (p_audience = 'all_owners' AND role = 'owner')
      OR (
        p_audience = 'city_drivers'
        AND role = 'driver'
        AND (
          lower(COALESCE(city, '')) = lower(COALESCE(trim(p_city), ''))
          OR lower(COALESCE(trim(p_city), '')) = ANY(COALESCE(also_serves_cities, ARRAY[]::TEXT[]))
        )
      )
    )
  LOOP
    INSERT INTO public.notifications (
      id, user_id, title, message, type, read, created_at
    ) VALUES (
      'notif_bc_' || replace(gen_random_uuid()::TEXT, '-', ''),
      v_user.id,
      p_title,
      p_body,
      'admin_announcement',
      false,
      now()
    );
    v_count := v_count + 1;
  END LOOP;

  INSERT INTO public.audit_logs (
    admin_uid, admin_name_or_email, action, target_uid, details, "timestamp"
  ) VALUES (
    COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    COALESCE(NULLIF(trim(p_admin_name), ''), 'Admin'),
    'ADMIN_BROADCAST',
    p_audience,
    jsonb_build_object('city', COALESCE(p_city, ''), 'title', p_title, 'recipients', v_count),
    now()
  );

  RETURN jsonb_build_object('success', true, 'recipients', v_count);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_force_cancel_booking(p_booking_id text, p_reason text, p_refund_amount numeric, p_admin_uid text, p_admin_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_booking RECORD;
  v_refund INTEGER;
BEGIN
  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id LIMIT 1;
  IF v_booking.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Booking not found.');
  END IF;

  v_refund := GREATEST(0, ROUND(COALESCE(p_refund_amount, 0)))::INTEGER;

  UPDATE public.bookings
  SET
    status = 'cancelled',
    cancelled_by = 'admin',
    cancelled_by_id = COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    cancelled_at = now(),
    cancel_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Cancelled by Admin'),
    refund_amount = v_refund,
    payment_status = CASE WHEN v_refund > 0 THEN 'refunded' ELSE payment_status END,
    updated_at = now()
  WHERE id = p_booking_id;

  IF v_booking.owner_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      id, user_id, title, message, type, booking_id, read, created_at
    ) VALUES (
      'notif_adm_cxl_o_' || replace(gen_random_uuid()::TEXT, '-', ''),
      v_booking.owner_id,
      'Booking Cancelled by Admin',
      'Booking #' || p_booking_id || ' was cancelled by Admin.' ||
        CASE WHEN v_refund > 0 THEN ' Refund of ₹' || v_refund::TEXT || ' initiated.' ELSE '' END,
      'booking_cancelled',
      p_booking_id,
      false,
      now()
    );
  END IF;

  IF v_booking.driver_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      id, user_id, title, message, type, booking_id, read, created_at
    ) VALUES (
      'notif_adm_cxl_d_' || replace(gen_random_uuid()::TEXT, '-', ''),
      v_booking.driver_id,
      'Ride Cancelled by Admin',
      'Ride #' || p_booking_id || ' was cancelled by Admin. Reason: ' || COALESCE(NULLIF(trim(p_reason), ''), 'Administrative action'),
      'booking_cancelled',
      p_booking_id,
      false,
      now()
    );
  END IF;

  INSERT INTO public.audit_logs (
    admin_uid, admin_name_or_email, action, target_uid, details, "timestamp"
  ) VALUES (
    COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    COALESCE(NULLIF(trim(p_admin_name), ''), 'Admin'),
    'BOOKING_FORCE_CANCELLED',
    p_booking_id,
    jsonb_build_object('reason', COALESCE(p_reason, ''), 'refundAmount', v_refund),
    now()
  );

  RETURN jsonb_build_object('success', true, 'refundAmount', v_refund);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_set_user_suspension(p_target_uid text, p_suspended boolean, p_reason text, p_admin_uid text, p_admin_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_user RECORD;
BEGIN
  SELECT * INTO v_user FROM public.users WHERE id = p_target_uid LIMIT 1;
  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User not found.');
  END IF;

  UPDATE public.users
  SET
    account_status = CASE WHEN p_suspended THEN 'suspended' ELSE 'active' END,
    suspended_reason = CASE WHEN p_suspended THEN NULLIF(trim(p_reason), '') ELSE NULL END,
    suspended_at = CASE WHEN p_suspended THEN now() ELSE NULL END
  WHERE id = p_target_uid;

  IF v_user.role = 'driver' THEN
    UPDATE public.drivers
    SET
      approved = CASE WHEN p_suspended THEN false ELSE true END,
      online = CASE WHEN p_suspended THEN false ELSE online END,
      status = CASE WHEN p_suspended THEN 'rejected' ELSE 'approved' END,
      rejection_reason = CASE WHEN p_suspended THEN COALESCE(NULLIF(trim(p_reason), ''), 'Suspended by Admin') ELSE NULL END,
      updated_at = now()
    WHERE id = p_target_uid;
  END IF;

  INSERT INTO public.notifications (
    id, user_id, title, message, type, read, created_at
  ) VALUES (
    'notif_susp_' || replace(gen_random_uuid()::TEXT, '-', ''),
    p_target_uid,
    CASE WHEN p_suspended THEN 'Account Suspended' ELSE 'Account Reactivated' END,
    CASE
      WHEN p_suspended THEN 'Your ActDrive account was suspended by Admin. Reason: ' || COALESCE(NULLIF(trim(p_reason), ''), 'Policy review')
      ELSE 'Your ActDrive account has been reactivated by Admin.'
    END,
    CASE WHEN p_suspended THEN 'account_suspended' ELSE 'account_reactivated' END,
    false,
    now()
  );

  INSERT INTO public.audit_logs (
    admin_uid, admin_name_or_email, action, target_uid, details, "timestamp"
  ) VALUES (
    COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    COALESCE(NULLIF(trim(p_admin_name), ''), 'Admin'),
    CASE WHEN p_suspended THEN 'USER_SUSPENDED' ELSE 'USER_REACTIVATED' END,
    p_target_uid,
    jsonb_build_object('role', v_user.role, 'reason', COALESCE(p_reason, '')),
    now()
  );

  RETURN jsonb_build_object('success', true, 'suspended', p_suspended);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.booking_alert_drivers(p_booking bookings)
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select d.id
  from public.drivers d
  left join public.users u on u.id = d.id
  where d.approved is true
    and d.status = 'approved'
    and coalesce(u.account_status, 'active') = 'active'
    and d.id <> all (coalesce(p_booking.excluded_driver_ids, '{}'::text[]))
    and d.id is distinct from p_booking.reopened_from_driver
    and d.id is distinct from p_booking.owner_id
    and lower(trim(p_booking.city)) = lower(trim(
      case
        when coalesce(d.current_city, u.current_city) is not null
         and coalesce(d.current_city_updated_at, u.current_city_updated_at) > now() - interval '12 hours'
          then coalesce(d.current_city, u.current_city)
        else coalesce(nullif(trim(d.city), ''), u.city)
      end
    ));
$function$
;

CREATE OR REPLACE FUNCTION public.booking_pickup_at(p_date text, p_time text, p_start text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
begin
  begin
    return (p_date || ' ' || p_time)::timestamp at time zone 'Asia/Kolkata';
  exception when others then
    begin
      return p_start::timestamp at time zone 'Asia/Kolkata';
    exception when others then
      return null;
    end;
  end;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.check_driver_platform_fee_clearance(p_driver_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_outstanding NUMERIC(10,2);
  v_pending_count INTEGER;
BEGIN
  SELECT COALESCE(SUM(amount), 0), COUNT(*)
  INTO v_outstanding, v_pending_count
  FROM public.platform_fee_payments
  WHERE driver_id = p_driver_id AND status IN ('pending', 'failed');

  RETURN jsonb_build_object(
    'ok', v_outstanding <= 0,
    'outstandingFees', v_outstanding,
    'pendingCount', v_pending_count
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.check_phone_registration(p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_clean TEXT;
  v_user RECORD;
  v_driver RECORD;
BEGIN
  v_clean := btrim(COALESCE(p_phone, ''));
  IF v_clean = '' THEN
    RETURN jsonb_build_object('exists', false);
  END IF;

  SELECT id, role, roles
    INTO v_user
    FROM public.users
   WHERE phone = v_clean
      OR right(regexp_replace(phone, '\D', '', 'g'), 10) = right(regexp_replace(v_clean, '\D', '', 'g'), 10)
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('exists', false);
  END IF;

  IF v_user.role = 'driver' THEN
    SELECT status, approved
      INTO v_driver
      FROM public.drivers
     WHERE id = v_user.id OR user_id = v_user.id
     LIMIT 1;

    RETURN jsonb_build_object(
      'exists', true,
      'role', v_user.role,
      'driverStatus', COALESCE(v_driver.status, 'draft'),
      'driverApproved', COALESCE(v_driver.approved, false)
    );
  END IF;

  RETURN jsonb_build_object(
    'exists', true,
    'role', v_user.role,
    'driverStatus', null,
    'driverApproved', null
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.decide_cancellation(p_request_id uuid, p_approve boolean, p_actor_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_actor_id);
  v_caller_role TEXT;
  v_caller_roles TEXT[];
  v_request RECORD;
  v_booking RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
  v_is_owner BOOLEAN;
  v_is_admin BOOLEAN;
  v_new_priority TEXT;
  v_driver RECORD;
BEGIN
  -- 1. Validate Caller
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  -- 2. Lock Cancellation Request Row FOR UPDATE
  SELECT * INTO v_request
  FROM public.cancel_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request % not found', p_request_id;
  END IF;

  -- Acceptance Test 7: Second decision on already decided request must fail
  IF v_request.status NOT IN ('pending', 'escalated') THEN
    RAISE EXCEPTION 'Cancellation request has already been decided with status: %', v_request.status;
  END IF;

  -- 3. Lock Booking Row FOR UPDATE
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = v_request.booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', v_request.booking_id;
  END IF;

  -- 4. Check Caller Role & Permission
  -- Acceptance Test 8: A non-owner, non-admin user calling decide_cancellation fails
  SELECT role, roles INTO v_caller_role, v_caller_roles
  FROM public.users
  WHERE id = v_caller;

  v_is_owner := (v_caller = v_booking.owner_id);
  v_is_admin := (v_caller_role = 'admin' OR 'admin' = ANY(COALESCE(v_caller_roles, ARRAY[]::TEXT[])));

  IF NOT (v_is_owner OR v_is_admin) THEN
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or an admin can decide cancellation';
  END IF;

  -- 5. Bypass direct cancel trigger in session
  PERFORM set_config('actdrive.in_rpc', 'true', true);

  -- 6. Process Decision
  IF p_approve IS TRUE THEN
    -- A. Update Request Status to 'approved'
    UPDATE public.cancel_requests
    SET
      status = 'approved',
      decided_at = v_now,
      decided_by = v_caller
    WHERE id = p_request_id;

    -- B. Determine new priority:
    -- If booking was urgent, stay 'urgent'; otherwise elevate to 'high'
    v_new_priority := CASE
      WHEN v_booking.is_urgent IS TRUE OR v_booking.priority = 'urgent' THEN 'urgent'
      ELSE 'high'
    END;

    -- C. Re-open Booking
    UPDATE public.bookings
    SET
      status = 'open',
      driver_id = NULL,
      driver_name = NULL,
      driver_phone = NULL,
      priority = v_new_priority,
      reopened_at = v_now,
      reopened_from_driver = v_request.driver_id,
      excluded_driver_ids = array_append(COALESCE(excluded_driver_ids, '{}'::TEXT[]), v_request.driver_id),
      updated_at = v_now
    WHERE id = v_booking.id;

    -- D. Notify Driver that cancellation is approved
    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      v_request.driver_id,
      'Cancellation Approved ✅',
      'Your cancellation request for booking #' || v_booking.id || ' has been approved. The trip has been unassigned.',
      'cancel_approved',
      v_booking.id,
      FALSE,
      jsonb_build_object(
        'bookingId', v_booking.id,
        'status', 'approved',
        'decidedBy', v_caller
      ),
      v_now
    );

    -- E. Notify all other available drivers about the re-opened trip
    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      'all_drivers',
      '⚡ High-Priority Re-opened Trip!',
      'Booking #' || v_booking.id || ' in ' || COALESCE(v_booking.city, 'your area') || ' (' || v_booking.pickup_area || ' → ' || v_booking.dropoff_area || ') is re-opened and available. Earn ₹' || v_booking.driver_pay || '.',
      'reopened_booking',
      v_booking.id,
      FALSE,
      jsonb_build_object(
        'bookingId', v_booking.id,
        'priority', v_new_priority,
        'city', v_booking.city,
        'pickupArea', v_booking.pickup_area,
        'dropoffArea', v_booking.dropoff_area,
        'driverPay', v_booking.driver_pay,
        'excludedDriverId', v_request.driver_id
      ),
      v_now
    );

    -- F. Audit Log
    INSERT INTO public.audit_logs (
      admin_uid,
      admin_name_or_email,
      action,
      target_uid,
      details,
      timestamp
    ) VALUES (
      v_caller,
      CASE WHEN v_is_admin THEN 'admin' ELSE 'owner' END,
      'cancel_approved',
      v_booking.id,
      jsonb_build_object(
        'request_id', p_request_id,
        'booking_id', v_booking.id,
        'driver_id', v_request.driver_id,
        'decided_by', v_caller,
        'priority', v_new_priority
      ),
      v_now
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'approved',
      'booking_status', 'open',
      'priority', v_new_priority
    );

  ELSE
    -- REJECT CANCELLATION
    -- A. Update Request Status to 'rejected'
    UPDATE public.cancel_requests
    SET
      status = 'rejected',
      decided_at = v_now,
      decided_by = v_caller
    WHERE id = p_request_id;

    -- B. Return Booking back to 'booked' (confirmed)
    UPDATE public.bookings
    SET
      status = 'booked',
      updated_at = v_now
    WHERE id = v_booking.id;

    -- C. Notify Driver that cancellation was rejected
    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      v_request.driver_id,
      'Cancellation Declined ❌',
      'Your cancellation request for booking #' || v_booking.id || ' was not approved. Please proceed with the ride as scheduled.',
      'cancel_rejected',
      v_booking.id,
      FALSE,
      jsonb_build_object(
        'bookingId', v_booking.id,
        'status', 'rejected',
        'decidedBy', v_caller
      ),
      v_now
    );

    -- D. Audit Log
    INSERT INTO public.audit_logs (
      admin_uid,
      admin_name_or_email,
      action,
      target_uid,
      details,
      timestamp
    ) VALUES (
      v_caller,
      CASE WHEN v_is_admin THEN 'admin' ELSE 'owner' END,
      'cancel_rejected',
      v_booking.id,
      jsonb_build_object(
        'request_id', p_request_id,
        'booking_id', v_booking.id,
        'driver_id', v_request.driver_id,
        'decided_by', v_caller
      ),
      v_now
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'rejected',
      'booking_status', 'booked'
    );
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.escalate_stale_cancel_requests()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count INTEGER := 0;
  v_rec RECORD;
  v_admin RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
BEGIN
  FOR v_rec IN
    SELECT cr.*, b.owner_name, b.driver_name, b.pickup_area, b.dropoff_area
    FROM public.cancel_requests cr
    JOIN public.bookings b ON b.id = cr.booking_id
    WHERE cr.status = 'pending' AND cr.respond_by < v_now
    FOR UPDATE OF cr
  LOOP
    -- 1. Mark as escalated
    UPDATE public.cancel_requests
    SET status = 'escalated'
    WHERE id = v_rec.id;

    -- 2. Notify Driver that request is escalated to Admin
    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      v_rec.driver_id,
      'Cancellation Escalated to Admin ⏳',
      'The owner did not respond in time for booking #' || v_rec.booking_id || '. ActDrive support has been alerted and will decide shortly.',
      'cancel_escalated',
      v_rec.booking_id,
      FALSE,
      jsonb_build_object(
        'requestId', v_rec.id,
        'bookingId', v_rec.booking_id,
        'status', 'escalated'
      ),
      v_now
    );

    -- 3. Notify Every Admin exactly ONCE per request
    FOR v_admin IN
      SELECT DISTINCT id FROM public.users
      WHERE role = 'admin' OR 'admin' = ANY(COALESCE(roles, ARRAY[]::TEXT[]))
    LOOP
      INSERT INTO public.notifications (
        id,
        user_id,
        title,
        message,
        type,
        booking_id,
        read,
        data,
        created_at
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_admin.id,
        '🚨 Escalated Cancel Request',
        'Owner timed out on cancellation for booking #' || v_rec.booking_id || '. Reason: "' || v_rec.reason || '". Admin decision needed.',
        'cancel_escalated',
        v_rec.booking_id,
        FALSE,
        jsonb_build_object(
          'requestId', v_rec.id,
          'bookingId', v_rec.booking_id,
          'driverId', v_rec.driver_id,
          'driverName', v_rec.driver_name,
          'reason', v_rec.reason,
          'respondBy', v_rec.respond_by
        ),
        v_now
      );
    END LOOP;

    -- 4. Audit Log Entry
    INSERT INTO public.audit_logs (
      admin_uid,
      admin_name_or_email,
      action,
      target_uid,
      details,
      timestamp
    ) VALUES (
      'system',
      'system_pg_cron',
      'cancel_escalated',
      v_rec.booking_id,
      jsonb_build_object(
        'request_id', v_rec.id,
        'booking_id', v_rec.booking_id,
        'driver_id', v_rec.driver_id,
        'reason', v_rec.reason,
        'timed_out_at', v_now
      ),
      v_now
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.expire_open_bookings()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_count integer;
begin
  perform set_config('actdrive.in_rpc', 'true', true);
  update public.bookings
  set status = 'expired', updated_at = now()
  where status = 'open'
    and public.booking_pickup_at(date, time, start_datetime) <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_block_driver_direct_cancel()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, current_setting('actdrive.caller_id', true));
  v_in_rpc BOOLEAN := current_setting('actdrive.in_rpc', true) = 'true';
  v_caller_role TEXT := NULL;
BEGIN
  -- Allow if operation is performed inside sanctioned security definer RPC
  IF v_in_rpc THEN
    RETURN NEW;
  END IF;

  IF v_caller IS NOT NULL THEN
    SELECT role INTO v_caller_role FROM public.users WHERE id = v_caller;
  END IF;

  -- Block drivers from directly cancelling bookings
  IF NEW.status = 'cancelled' THEN
    IF (v_caller IS NOT NULL AND (v_caller = OLD.driver_id OR v_caller_role = 'driver')) THEN
      RAISE EXCEPTION 'Drivers cannot cancel bookings directly. Please request cancellation with owner approval.';
    END IF;

    -- If this is an assigned driver booking and caller is not the owner or admin
    IF OLD.driver_id IS NOT NULL AND v_caller IS NOT NULL AND v_caller != OLD.owner_id AND v_caller_role != 'admin' THEN
      RAISE EXCEPTION 'Drivers cannot cancel bookings directly. Please request cancellation with owner approval.';
    END IF;
  END IF;

  -- Block drivers from directly unassigning themselves back to 'open'
  IF OLD.status IN ('booked', 'confirmed') AND NEW.status = 'open' THEN
    IF (v_caller IS NOT NULL AND (v_caller = OLD.driver_id OR v_caller_role = 'driver')) THEN
      RAISE EXCEPTION 'Drivers cannot unassign or re-open bookings directly. Use request_driver_cancellation.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_booking_lifecycle_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_old text := case when tg_op = 'UPDATE' then old.status else null end;
  v_urgent boolean := coalesce(new.is_urgent, false) or new.priority = 'urgent';
  v_pickup timestamptz;
  v_when text;
  v_route text;
  v_city text;
  v_key text;
  v_driver text;
  v_count integer;
  v_title text;
  v_type text;
  v_retract text[];
  v_retract_msg text;
begin
  begin
    v_pickup := public.booking_pickup_at(new.date, new.time, new.start_datetime);
    v_when := coalesce(to_char(v_pickup at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI AM'), new.date || ' ' || new.time);
    v_route := coalesce(nullif(new.pickup_area, ''), 'Pickup') || ' → ' || coalesce(nullif(new.dropoff_area, ''), 'Drop');
    v_city := initcap(coalesce(nullif(new.city, ''), 'your city'));

    if new.status = 'open' and v_old is distinct from 'open' then
      -- New or re-opened booking: alert every eligible driver once.
      -- created_at makes the key unique per booking even if an id is ever reused.
      v_key := 'available:' || coalesce(new.created_at::text, '') || ':' || coalesce(new.date, '') || ' '
        || coalesce(new.time, '') || ':' || coalesce(new.reopened_at::text, '');
      v_type := case when v_urgent then 'urgent_booking' when tg_op = 'UPDATE' then 'ride_reopened' else 'booking_created' end;
      v_title := case
        when v_urgent then '🚨 Urgent ride in ' || v_city
        when tg_op = 'UPDATE' then 'Ride available again in ' || v_city
        else 'New ride in ' || v_city
      end;

      for v_driver in select public.booking_alert_drivers(new) loop
        insert into public.notification_dispatches (booking_id, user_id, event_key)
        values (new.id, v_driver, v_key)
        on conflict do nothing;
        get diagnostics v_count = row_count;

        if v_count > 0 then
          insert into public.notifications (user_id, title, message, type, booking_id, data)
          values (
            v_driver, v_title,
            '#' || new.id || ' · ' || v_route || ' · ' || v_when || ' · Earn ₹' || coalesce(new.driver_pay::text, '—') || '. Tap to view and accept.',
            v_type, new.id,
            jsonb_build_object(
              'bookingId', new.id, 'city', new.city, 'pickupArea', new.pickup_area,
              'dropoffArea', new.dropoff_area, 'date', new.date, 'time', new.time,
              'driverPay', new.driver_pay, 'isUrgent', v_urgent, 'url', '/'
            )
          );
        end if;
      end loop;

    elsif v_old = 'open' and new.status <> 'open' then
      -- Booking left the open pool: replace the alert on every other alerted driver's phone.
      select array_agg(distinct nd.user_id) into v_retract
      from public.notification_dispatches nd
      where nd.booking_id = new.id
        and nd.event_key like 'available:%'
        and nd.user_id is distinct from new.driver_id;

      if new.status in ('booked', 'confirmed') and new.driver_id is not null then
        v_retract_msg := 'Ride #' || new.id || ' was taken by another driver.';

        insert into public.notifications (user_id, title, message, type, booking_id, data)
        values (
          new.owner_id, 'Driver accepted your ride ✅',
          coalesce(nullif(new.driver_name, ''), 'A driver') || ' accepted booking #' || new.id || ' (' || v_route || ', ' || v_when || ').'
            || case when coalesce(new.driver_phone, '') <> '' then ' Contact: ' || new.driver_phone || '.' else '' end,
          'driver_accepted', new.id,
          jsonb_build_object('bookingId', new.id, 'driverId', new.driver_id, 'driverName', new.driver_name,
                             'driverPhone', new.driver_phone, 'url', '/booking/' || new.id)
        );

        insert into public.notifications (user_id, title, message, type, booking_id, data)
        values (
          new.driver_id, 'Ride confirmed ✅',
          'Booking #' || new.id || ' is yours. Pickup ' || v_when || ' at ' || coalesce(nullif(new.pickup_area, ''), 'the pickup point')
            || ' for ' || coalesce(nullif(new.owner_name, ''), 'the owner') || '.',
          'driver_accepted', new.id,
          jsonb_build_object('bookingId', new.id, 'ownerName', new.owner_name, 'url', '/ride/' || new.id)
        );

      elsif new.status = 'expired' then
        v_retract_msg := 'Ride #' || new.id || ' has expired.';

        insert into public.notifications (user_id, title, message, type, booking_id, data)
        values (
          new.owner_id, 'Booking expired ⏰',
          'No driver accepted booking #' || new.id || ' (' || v_route || ') before the pickup time (' || v_when
            || '). Open it to reschedule or cancel.',
          'booking_expired', new.id,
          jsonb_build_object('bookingId', new.id, 'url', '/booking/' || new.id)
        );

      elsif new.status = 'cancelled' then
        v_retract_msg := 'Ride #' || new.id || ' was cancelled.';
      else
        v_retract_msg := 'Ride #' || new.id || ' is no longer available.';
      end if;

      if v_retract is not null and array_length(v_retract, 1) > 0 then
        perform public.actdrive_call_function('send-push', jsonb_build_object(
          'mode', 'replace', 'bookingId', new.id, 'userIds', to_jsonb(v_retract),
          'title', 'Ride no longer available', 'body', v_retract_msg
        ));
      end if;
    end if;
  exception when others then
    raise warning 'fn_booking_lifecycle_notify(%): %', new.id, sqlerrm;
  end;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_notify_urgent_booking()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.is_urgent IS TRUE OR NEW.priority = 'urgent' THEN
    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      'all_drivers',
      '🚨 URGENT Ride Alert!',
      'Urgent booking #' || NEW.id || ' in ' || COALESCE(NEW.city, 'your area') || ' (' || NEW.pickup_area || ' → ' || NEW.dropoff_area || ') · Earn ₹' || NEW.driver_pay || '. Tap to accept immediately.',
      'urgent_booking',
      NEW.id,
      FALSE,
      jsonb_build_object(
        'bookingId', NEW.id,
        'isUrgent', true,
        'city', NEW.city,
        'pickupArea', NEW.pickup_area,
        'dropoffArea', NEW.dropoff_area,
        'price', NEW.price,
        'driverPay', NEW.driver_pay,
        'date', NEW.date,
        'time', NEW.time
      ),
      timezone('utc'::TEXT, now())
    );
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_push_on_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- Shared broadcast rows ('all_drivers', ...) are in-app only; drivers get personal rows.
  if new.user_id is not null and new.user_id not like 'all\_%' then
    perform public.actdrive_call_function('send-push', jsonb_build_object('type', 'INSERT', 'record', to_jsonb(new)));
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_set_booking_priority()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.is_urgent IS TRUE THEN
    NEW.priority := 'urgent';
  ELSIF NEW.priority IS NULL THEN
    NEW.priority := 'normal';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.has_push_subscription()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.push_subscriptions where user_id = auth.uid()::text);
$function$
;

CREATE OR REPLACE FUNCTION public.recompute_driver_wallet(p_driver_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_credits NUMERIC(10,2);
  v_debits NUMERIC(10,2);
  v_outstanding NUMERIC(10,2);
  v_balance NUMERIC(10,2);
BEGIN
  SELECT
    COALESCE(SUM(CASE WHEN type = 'credit' AND status = 'completed' THEN amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'debit' AND status = 'completed' THEN amount ELSE 0 END), 0)
  INTO v_credits, v_debits
  FROM public.wallet_transactions
  WHERE driver_id = p_driver_id;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_outstanding
  FROM public.platform_fee_payments
  WHERE driver_id = p_driver_id AND status IN ('pending', 'failed');

  v_balance := v_credits - v_debits;

  INSERT INTO public.driver_wallets (
    driver_id, balance, dues, outstanding_fees, total_credits, total_debits, updated_at
  )
  VALUES (
    p_driver_id, v_balance, v_outstanding, v_outstanding, v_credits, v_debits, now()
  )
  ON CONFLICT (driver_id) DO UPDATE SET
    balance = EXCLUDED.balance,
    dues = EXCLUDED.dues,
    outstanding_fees = EXCLUDED.outstanding_fees,
    total_credits = EXCLUDED.total_credits,
    total_debits = EXCLUDED.total_debits,
    updated_at = now();

  RETURN jsonb_build_object(
    'driverId', p_driver_id,
    'balance', v_balance,
    'outstandingFees', v_outstanding,
    'totalCredits', v_credits,
    'totalDebits', v_debits
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.record_failed_platform_fee_payment(p_driver_id text, p_payment_ids text[], p_gateway text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  UPDATE public.platform_fee_payments
  SET
    status = 'failed',
    payment_gateway = p_gateway,
    failure_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Payment failed or cancelled'),
    updated_at = now()
  WHERE id = ANY(p_payment_ids)
    AND driver_id = p_driver_id
    AND status IN ('pending', 'failed');

  PERFORM public.recompute_driver_wallet(p_driver_id);
  RETURN jsonb_build_object('success', true);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.record_trip_platform_fee(p_driver_id text, p_booking_id text, p_fee_amount numeric, p_fee_percent numeric DEFAULT 3.00)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_existing RECORD;
  v_fee_id TEXT;
  v_amount NUMERIC(10,2);
  v_wallet JSONB;
BEGIN
  v_amount := GREATEST(0, ROUND(COALESCE(p_fee_amount, 0), 2));

  SELECT * INTO v_existing
  FROM public.platform_fee_payments
  WHERE booking_id = p_booking_id
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    v_wallet := public.recompute_driver_wallet(p_driver_id);
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'paymentId', v_existing.id,
      'status', v_existing.status,
      'wallet', v_wallet
    );
  END IF;

  v_fee_id := 'pfee_' || replace(gen_random_uuid()::TEXT, '-', '');

  INSERT INTO public.platform_fee_payments (
    id, driver_id, booking_id, amount, fee_percent,
    status, created_at, updated_at
  ) VALUES (
    v_fee_id,
    p_driver_id,
    p_booking_id,
    v_amount,
    COALESCE(p_fee_percent, 3.00),
    CASE WHEN v_amount <= 0 THEN 'paid' ELSE 'pending' END,
    now(),
    now()
  );

  IF v_amount > 0 THEN
    INSERT INTO public.wallet_transactions (
      id, driver_id, booking_id, amount, type, status, reason, created_at
    ) VALUES (
      'txn_due_' || replace(gen_random_uuid()::TEXT, '-', ''),
      p_driver_id,
      p_booking_id,
      v_amount,
      'fee_due',
      'pending',
      'Platform fee due for completed booking #' || p_booking_id,
      now()
    );

    INSERT INTO public.notifications (
      id, user_id, title, message, type, booking_id, read, created_at
    ) VALUES (
      'notif_pfee_' || replace(gen_random_uuid()::TEXT, '-', ''),
      p_driver_id,
      'Platform Fee Payment Due',
      'Please pay ₹' || v_amount::TEXT || ' platform fee for completed ride #' || p_booking_id || ' before accepting your next ride.',
      'platform_fee_due',
      p_booking_id,
      false,
      now()
    );
  END IF;

  v_wallet := public.recompute_driver_wallet(p_driver_id);

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'paymentId', v_fee_id,
    'amount', v_amount,
    'wallet', v_wallet
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.remove_push_subscription(p_endpoint text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from public.push_subscriptions
  where endpoint = p_endpoint and user_id = auth.uid()::text;
  return jsonb_build_object('success', true);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.request_driver_cancellation(p_booking_id text, p_reason text, p_actor_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_actor_id);
  v_caller_role TEXT;
  v_booking RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
  v_pickup_time TIMESTAMPTZ;
  v_respond_by TIMESTAMPTZ;
  v_request_id UUID;
BEGIN
  -- 1. Validate Caller
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  -- 2. Validate Reason Length (3 to 500 characters)
  IF length(trim(p_reason)) < 3 OR length(p_reason) > 500 THEN
    RAISE EXCEPTION 'Cancellation reason must be between 3 and 500 characters';
  END IF;

  -- 3. Row Lock Booking FOR UPDATE
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  -- 4. Check Caller is assigned driver or admin
  SELECT role INTO v_caller_role FROM public.users WHERE id = v_caller;

  IF v_booking.driver_id != v_caller AND v_caller_role != 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: Only the assigned driver can request cancellation';
  END IF;

  -- 5. Validate Current Booking Status (must be booked/confirmed)
  IF v_booking.status NOT IN ('booked', 'confirmed') THEN
    RAISE EXCEPTION 'Cancellation can only be requested for booked trips. Current status: %', v_booking.status;
  END IF;

  -- 6. Check for Existing Active Request
  IF EXISTS (
    SELECT 1 FROM public.cancel_requests
    WHERE booking_id = p_booking_id AND status IN ('pending', 'escalated')
  ) THEN
    RAISE EXCEPTION 'A cancellation request is already pending or escalated for this booking';
  END IF;

  -- 7. Calculate Response Window:
  -- 10 minutes if pickup is within 2 hours, otherwise 30 minutes
  BEGIN
    v_pickup_time := (v_booking.date || ' ' || v_booking.time)::TIMESTAMPTZ;
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      v_pickup_time := v_booking.start_datetime::TIMESTAMPTZ;
    EXCEPTION WHEN OTHERS THEN
      v_pickup_time := v_now + interval '3 hours';
    END;
  END;

  IF v_pickup_time <= (v_now + interval '2 hours') THEN
    v_respond_by := v_now + interval '10 minutes';
  ELSE
    v_respond_by := v_now + interval '30 minutes';
  END IF;

  -- 8. Mark Session Context to bypass direct cancellation guard trigger
  PERFORM set_config('actdrive.in_rpc', 'true', true);

  -- 9. Update Booking Status to 'cancel_requested'
  UPDATE public.bookings
  SET
    status = 'cancel_requested',
    updated_at = v_now
  WHERE id = p_booking_id;

  -- 10. Insert Cancel Request Record
  INSERT INTO public.cancel_requests (
    booking_id,
    driver_id,
    owner_id,
    reason,
    status,
    requested_at,
    respond_by
  ) VALUES (
    p_booking_id,
    v_booking.driver_id,
    v_booking.owner_id,
    p_reason,
    'pending',
    v_now,
    v_respond_by
  )
  RETURNING id INTO v_request_id;

  -- 11. Instant Notification for the Car Owner
  INSERT INTO public.notifications (
    id,
    user_id,
    title,
    message,
    type,
    booking_id,
    read,
    data,
    created_at
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_booking.owner_id,
    'Driver Requested Cancellation ⚠️',
    'Driver ' || COALESCE(v_booking.driver_name, 'Driver') || ' has requested to cancel booking #' || p_booking_id || '. Reason: "' || p_reason || '". Please respond by ' || to_char(v_respond_by, 'HH12:MI AM') || '.',
    'cancel_requested',
    p_booking_id,
    FALSE,
    jsonb_build_object(
      'requestId', v_request_id,
      'bookingId', p_booking_id,
      'driverId', v_booking.driver_id,
      'driverName', v_booking.driver_name,
      'reason', p_reason,
      'respondBy', v_respond_by
    ),
    v_now
  );

  -- 12. Audit Log Entry
  INSERT INTO public.audit_logs (
    admin_uid,
    admin_name_or_email,
    action,
    target_uid,
    details,
    timestamp
  ) VALUES (
    v_caller,
    COALESCE(v_booking.driver_name, v_caller),
    'cancel_requested',
    p_booking_id,
    jsonb_build_object(
      'request_id', v_request_id,
      'booking_id', p_booking_id,
      'driver_id', v_booking.driver_id,
      'reason', p_reason,
      'respond_by', v_respond_by
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_request_id,
    'respond_by', v_respond_by,
    'status', 'cancel_requested'
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid text := auth.uid()::text;
begin
  if v_uid is null then
    raise exception 'Sign in to enable ride alerts.';
  end if;
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Invalid push subscription.';
  end if;

  -- An endpoint belongs to one browser; if another account used this device, it moves here.
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, v_uid, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update set
    user_id = excluded.user_id,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent,
    updated_at = now(),
    failure_count = 0;

  return jsonb_build_object('success', true);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.verify_and_settle_platform_fee(p_driver_id text, p_payment_ids text[], p_gateway text, p_gateway_payment_id text, p_gateway_order_id text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_already_settled INTEGER;
  v_total_paid NUMERIC(10,2);
  v_count INTEGER;
  v_wallet JSONB;
  v_rec RECORD;
BEGIN
  IF COALESCE(trim(p_gateway_payment_id), '') = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Missing payment gateway verification reference.');
  END IF;

  -- Idempotency check: prevent duplicate payment processing
  IF COALESCE(trim(p_idempotency_key), '') <> '' THEN
    SELECT COUNT(*) INTO v_already_settled
    FROM public.platform_fee_payments
    WHERE left(idempotency_key, length(p_idempotency_key) + 1) = p_idempotency_key || '_' AND status = 'paid';

    IF v_already_settled > 0 THEN
      v_wallet := public.recompute_driver_wallet(p_driver_id);
      RETURN jsonb_build_object('success', true, 'duplicate', true, 'wallet', v_wallet);
    END IF;
  END IF;

  SELECT COALESCE(SUM(amount), 0), COUNT(*)
  INTO v_total_paid, v_count
  FROM public.platform_fee_payments
  WHERE id = ANY(p_payment_ids)
    AND driver_id = p_driver_id
    AND status IN ('pending', 'failed');

  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'No pending platform fees found for settlement.');
  END IF;

  FOR v_rec IN
    SELECT id, booking_id, amount
    FROM public.platform_fee_payments
    WHERE id = ANY(p_payment_ids)
      AND driver_id = p_driver_id
      AND status IN ('pending', 'failed')
    FOR UPDATE
  LOOP
    UPDATE public.platform_fee_payments
    SET
      status = 'paid',
      payment_gateway = p_gateway,
      gateway_payment_id = p_gateway_payment_id,
      gateway_order_id = p_gateway_order_id,
      idempotency_key = COALESCE(NULLIF(trim(p_idempotency_key), ''), p_gateway_payment_id) || '_' || v_rec.id,
      failure_reason = NULL,
      paid_at = now(),
      updated_at = now()
    WHERE id = v_rec.id;

    UPDATE public.wallet_transactions
    SET
      status = 'completed',
      payment_reference = p_gateway_payment_id
    WHERE driver_id = p_driver_id
      AND booking_id = v_rec.booking_id
      AND type = 'fee_due'
      AND status = 'pending';

    INSERT INTO public.wallet_transactions (
      id, driver_id, booking_id, amount, type, status, reason, payment_reference, created_at
    ) VALUES (
      'txn_paid_' || replace(gen_random_uuid()::TEXT, '-', ''),
      p_driver_id,
      v_rec.booking_id,
      v_rec.amount,
      'fee_paid',
      'completed',
      'Platform fee paid for booking #' || v_rec.booking_id || ' via ' || COALESCE(p_gateway, 'UPI'),
      p_gateway_payment_id,
      now()
    );
  END LOOP;

  v_wallet := public.recompute_driver_wallet(p_driver_id);

  RETURN jsonb_build_object(
    'success', true,
    'settledCount', v_count,
    'totalPaid', v_total_paid,
    'wallet', v_wallet
  );
END;
$function$
;

CREATE TRIGGER trg_block_driver_direct_cancel BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION fn_block_driver_direct_cancel();

CREATE TRIGGER trg_booking_lifecycle_notify AFTER INSERT OR UPDATE OF status ON public.bookings FOR EACH ROW EXECUTE FUNCTION fn_booking_lifecycle_notify();

CREATE TRIGGER trg_booking_priority BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION fn_set_booking_priority();

CREATE TRIGGER trg_push_on_notification AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION fn_push_on_notification();

alter table public.audit_logs enable row level security;

alter table public.bookings enable row level security;

alter table public.bookings_private enable row level security;

alter table public.cancel_requests enable row level security;

alter table public.config enable row level security;

alter table public.driver_wallets enable row level security;

alter table public.drivers enable row level security;

alter table public.notification_dispatches enable row level security;

alter table public.notifications enable row level security;

alter table public.platform_fee_payments enable row level security;

alter table public.push_subscriptions enable row level security;

alter table public.support_tickets enable row level security;

alter table public.users enable row level security;

alter table public.wallet_transactions enable row level security;

create policy "Allow public all on audit_logs" on public.audit_logs as PERMISSIVE for ALL to public using (true);

create policy "Allow public delete on bookings" on public.bookings as PERMISSIVE for DELETE to public using (true);

create policy "Allow public insert on bookings" on public.bookings as PERMISSIVE for INSERT to public with check (true);

create policy "Allow public read on bookings" on public.bookings as PERMISSIVE for SELECT to public using (true);

create policy "Allow public update on bookings" on public.bookings as PERMISSIVE for UPDATE to public using (true);

create policy "Allow public all on bookings_private" on public.bookings_private as PERMISSIVE for ALL to public using (true);

create policy "Allow driver, owner and admins read on cancel_requests" on public.cancel_requests as PERMISSIVE for SELECT to public using ((((auth.uid())::text = driver_id) OR ((auth.uid())::text = owner_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (auth.uid())::text) AND ((users.role = 'admin'::text) OR ('admin'::text = ANY (COALESCE(users.roles, ARRAY[]::text[]))))))) OR (auth.role() = 'anon'::text)));

create policy "Allow public all on config" on public.config as PERMISSIVE for ALL to public using (true);

create policy driver_wallets_all on public.driver_wallets as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Allow public all on drivers" on public.drivers as PERMISSIVE for ALL to public using (true);

create policy "Allow public all on notifications" on public.notifications as PERMISSIVE for ALL to public using (true);

create policy platform_fee_payments_all on public.platform_fee_payments as PERMISSIVE for ALL to public using (true) with check (true);

create policy support_tickets_all on public.support_tickets as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Allow public all on users" on public.users as PERMISSIVE for ALL to public using (true);

create policy wallet_transactions_all on public.wallet_transactions as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Allow public delete on storage documents" on storage.objects as PERMISSIVE for DELETE to public using ((bucket_id = 'documents'::text));

create policy "Allow public insert on storage documents" on storage.objects as PERMISSIVE for INSERT to public with check ((bucket_id = 'documents'::text));

create policy "Allow public read on storage documents" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'documents'::text));

create policy "Allow public update on storage documents" on storage.objects as PERMISSIVE for UPDATE to public using ((bucket_id = 'documents'::text));

alter table public.bookings replica identity full;

alter table public.cancel_requests replica identity full;

alter table public.config replica identity full;

alter table public.driver_wallets replica identity full;

alter table public.drivers replica identity full;

alter table public.notifications replica identity full;

alter table public.platform_fee_payments replica identity full;

alter table public.support_tickets replica identity full;

alter table public.users replica identity full;

alter table public.wallet_transactions replica identity full;

alter publication supabase_realtime add table public.bookings;

alter publication supabase_realtime add table public.cancel_requests;

alter publication supabase_realtime add table public.config;

alter publication supabase_realtime add table public.driver_wallets;

alter publication supabase_realtime add table public.drivers;

alter publication supabase_realtime add table public.notifications;

alter publication supabase_realtime add table public.platform_fee_payments;

alter publication supabase_realtime add table public.support_tickets;

alter publication supabase_realtime add table public.users;

alter publication supabase_realtime add table public.wallet_transactions;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('documents', 'documents', true, null, null) on conflict (id) do nothing;

revoke execute on function public.actdrive_call_function(p_function text, p_body jsonb) from anon;

revoke execute on function public.actdrive_call_function(p_function text, p_body jsonb) from authenticated;

revoke execute on function public.booking_alert_drivers(p_booking bookings) from anon;

revoke execute on function public.booking_alert_drivers(p_booking bookings) from authenticated;

revoke execute on function public.expire_open_bookings() from anon;

revoke execute on function public.expire_open_bookings() from authenticated;

revoke execute on function public.fn_booking_lifecycle_notify() from anon;

revoke execute on function public.fn_booking_lifecycle_notify() from authenticated;

revoke execute on function public.fn_push_on_notification() from anon;

revoke execute on function public.fn_push_on_notification() from authenticated;

revoke execute on function public.has_push_subscription() from anon;

revoke execute on function public.remove_push_subscription(p_endpoint text) from anon;

revoke execute on function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text) from anon;

commit;
