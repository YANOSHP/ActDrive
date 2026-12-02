-- ActDrive Launch Migration: Complete Admin Controls, Suspension, Support Tickets,
-- Booking Force-Cancel/Refund, Wallet Adjustments, and Broadcast Notifications.

-- 1. Account suspension columns on users
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;

-- 2. Support & Complaint Tickets table
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_role TEXT NOT NULL DEFAULT 'owner',
  user_name TEXT NOT NULL DEFAULT '',
  user_phone TEXT NOT NULL DEFAULT '',
  booking_id TEXT,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  admin_response TEXT,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "support_tickets_all" ON public.support_tickets;
CREATE POLICY "support_tickets_all" ON public.support_tickets
  FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.support_tickets REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'support_tickets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.support_tickets;
  END IF;
END $$;

-- 3. RPC: Suspend or Reactivate an Owner or Driver
CREATE OR REPLACE FUNCTION public.admin_set_user_suspension(
  p_target_uid TEXT,
  p_suspended BOOLEAN,
  p_reason TEXT,
  p_admin_uid TEXT,
  p_admin_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
    id, user_id, title, body, type, read, created_at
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
    id, admin_uid, admin_name_or_email, action, target_uid, details, created_at
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::TEXT, '-', ''),
    COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    COALESCE(NULLIF(trim(p_admin_name), ''), 'Admin'),
    CASE WHEN p_suspended THEN 'USER_SUSPENDED' ELSE 'USER_REACTIVATED' END,
    p_target_uid,
    jsonb_build_object('role', v_user.role, 'reason', COALESCE(p_reason, '')),
    now()
  );

  RETURN jsonb_build_object('success', true, 'suspended', p_suspended);
END;
$$;

-- 4. RPC: Admin Force-Cancel Booking & Optional Refund
CREATE OR REPLACE FUNCTION public.admin_force_cancel_booking(
  p_booking_id TEXT,
  p_reason TEXT,
  p_refund_amount NUMERIC,
  p_admin_uid TEXT,
  p_admin_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
      id, user_id, title, body, type, booking_id, read, created_at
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
      id, user_id, title, body, type, booking_id, read, created_at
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
    id, admin_uid, admin_name_or_email, action, target_uid, details, created_at
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::TEXT, '-', ''),
    COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    COALESCE(NULLIF(trim(p_admin_name), ''), 'Admin'),
    'BOOKING_FORCE_CANCELLED',
    p_booking_id,
    jsonb_build_object('reason', COALESCE(p_reason, ''), 'refundAmount', v_refund),
    now()
  );

  RETURN jsonb_build_object('success', true, 'refundAmount', v_refund);
END;
$$;

-- 5. RPC: Admin Manual Wallet Adjustment or Fee Waiver
CREATE OR REPLACE FUNCTION public.admin_adjust_driver_wallet(
  p_driver_id TEXT,
  p_amount NUMERIC,
  p_action TEXT, -- 'credit' | 'debit' | 'waive_fees'
  p_reason TEXT,
  p_admin_uid TEXT,
  p_admin_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
    id, admin_uid, admin_name_or_email, action, target_uid, details, created_at
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::TEXT, '-', ''),
    COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    COALESCE(NULLIF(trim(p_admin_name), ''), 'Admin'),
    'WALLET_' || upper(p_action),
    p_driver_id,
    jsonb_build_object('amount', v_amt, 'reason', COALESCE(p_reason, '')),
    now()
  );

  RETURN jsonb_build_object('success', true, 'wallet', v_wallet);
END;
$$;

-- 6. RPC: Admin Broadcast Notification
CREATE OR REPLACE FUNCTION public.admin_broadcast_notification(
  p_audience TEXT, -- 'all_drivers' | 'all_owners' | 'all_users' | 'city_drivers'
  p_city TEXT,
  p_title TEXT,
  p_body TEXT,
  p_admin_uid TEXT,
  p_admin_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
      id, user_id, title, body, type, read, created_at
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
    id, admin_uid, admin_name_or_email, action, target_uid, details, created_at
  ) VALUES (
    'audit_' || replace(gen_random_uuid()::TEXT, '-', ''),
    COALESCE(NULLIF(trim(p_admin_uid), ''), 'admin'),
    COALESCE(NULLIF(trim(p_admin_name), ''), 'Admin'),
    'ADMIN_BROADCAST',
    p_audience,
    jsonb_build_object('city', COALESCE(p_city, ''), 'title', p_title, 'recipients', v_count),
    now()
  );

  RETURN jsonb_build_object('success', true, 'recipients', v_count);
END;
$$;
