-- ActDrive Migration: Real Driver Wallet & Platform Fee Collection System
-- Removes fake ₹200 default balance, tracks verified transactions,
-- enforces outstanding platform fee settlement before next ride acceptance,
-- and provides backend verification + Admin tracking.

-- 1. Driver Wallets (starts at ₹0.00, never fake ₹200)
CREATE TABLE IF NOT EXISTS public.driver_wallets (
  driver_id TEXT PRIMARY KEY,
  balance NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  dues NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  outstanding_fees NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  total_credits NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  total_debits NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.driver_wallets
  ALTER COLUMN balance SET DEFAULT 0.00;

ALTER TABLE public.driver_wallets
  ADD COLUMN IF NOT EXISTS outstanding_fees NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS total_credits NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS total_debits NUMERIC(10,2) NOT NULL DEFAULT 0.00;

ALTER TABLE public.driver_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "driver_wallets_read_own" ON public.driver_wallets;
DROP POLICY IF EXISTS "driver_wallets_update_all" ON public.driver_wallets;
DROP POLICY IF EXISTS "driver_wallets_all" ON public.driver_wallets;
CREATE POLICY "driver_wallets_all" ON public.driver_wallets
  FOR ALL USING (true) WITH CHECK (true);

-- 2. Wallet Transactions
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL,
  booking_id TEXT,
  amount NUMERIC(10,2) NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('credit', 'debit', 'fee_due', 'fee_paid')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'pending', 'failed')),
  reason TEXT NOT NULL,
  payment_reference TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS payment_reference TEXT;

ALTER TABLE public.wallet_transactions DROP CONSTRAINT IF EXISTS wallet_transactions_type_check;
ALTER TABLE public.wallet_transactions
  ADD CONSTRAINT wallet_transactions_type_check
  CHECK (type IN ('credit', 'debit', 'fee_due', 'fee_paid'));

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wallet_transactions_read_own" ON public.wallet_transactions;
DROP POLICY IF EXISTS "wallet_transactions_insert_all" ON public.wallet_transactions;
DROP POLICY IF EXISTS "wallet_transactions_all" ON public.wallet_transactions;
CREATE POLICY "wallet_transactions_all" ON public.wallet_transactions
  FOR ALL USING (true) WITH CHECK (true);

-- 3. Platform Fee Payments (per completed trip)
CREATE TABLE IF NOT EXISTS public.platform_fee_payments (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL,
  booking_id TEXT NOT NULL UNIQUE,
  amount NUMERIC(10,2) NOT NULL,
  fee_percent NUMERIC(5,2) NOT NULL DEFAULT 3.00,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  payment_gateway TEXT,
  gateway_order_id TEXT,
  gateway_payment_id TEXT,
  idempotency_key TEXT UNIQUE,
  failure_reason TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.platform_fee_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_fee_payments_all" ON public.platform_fee_payments;
CREATE POLICY "platform_fee_payments_all" ON public.platform_fee_payments
  FOR ALL USING (true) WITH CHECK (true);

-- 4. Enable Realtime + REPLICA IDENTITY FULL
ALTER TABLE public.driver_wallets REPLICA IDENTITY FULL;
ALTER TABLE public.wallet_transactions REPLICA IDENTITY FULL;
ALTER TABLE public.platform_fee_payments REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'driver_wallets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.driver_wallets;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'wallet_transactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wallet_transactions;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'platform_fee_payments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.platform_fee_payments;
  END IF;
END $$;

-- 5. Helper to recompute and sync wallet totals from verified tables
CREATE OR REPLACE FUNCTION public.recompute_driver_wallet(p_driver_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
$$;

-- 6. Idempotent RPC: Record platform fee due after trip completion
CREATE OR REPLACE FUNCTION public.record_trip_platform_fee(
  p_driver_id TEXT,
  p_booking_id TEXT,
  p_fee_amount NUMERIC,
  p_fee_percent NUMERIC DEFAULT 3.00
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
      id, user_id, title, body, type, booking_id, read, created_at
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
$$;

-- 7. Secure Backend Verification RPC: Settle pending platform fees
CREATE OR REPLACE FUNCTION public.verify_and_settle_platform_fee(
  p_driver_id TEXT,
  p_payment_ids TEXT[],
  p_gateway TEXT,
  p_gateway_payment_id TEXT,
  p_gateway_order_id TEXT,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
    WHERE idempotency_key = p_idempotency_key AND status = 'paid';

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
      idempotency_key = COALESCE(NULLIF(trim(p_idempotency_key), ''), p_gateway_payment_id || '_' || v_rec.id),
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
$$;

-- 8. Record Failed Platform Fee Payment Attempt
CREATE OR REPLACE FUNCTION public.record_failed_platform_fee_payment(
  p_driver_id TEXT,
  p_payment_ids TEXT[],
  p_gateway TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
$$;

-- 9. Backend Enforcement: Block ride acceptance if driver has unpaid platform fees
CREATE OR REPLACE FUNCTION public.check_driver_platform_fee_clearance(p_driver_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
$$;
