-- ============================================================================
-- ActDrive Migration: Fare, 3% Fees, Driver Wallet, and Payment Modes System
-- ============================================================================

-- 1. Extend fare_config table with new remote config fields
ALTER TABLE public.fare_config
  ADD COLUMN IF NOT EXISTS rate_per_hour INTEGER NOT NULL DEFAULT 125,
  ADD COLUMN IF NOT EXISTS t_board_rate_per_hour INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS local_rate_per_hour NUMERIC(6,2) NOT NULL DEFAULT 108.33,
  ADD COLUMN IF NOT EXISTS local_t_board_rate_per_hour NUMERIC(6,2) NOT NULL DEFAULT 83.33,
  ADD COLUMN IF NOT EXISTS local_owner_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 3.0,
  ADD COLUMN IF NOT EXISTS local_driver_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 3.0,
  ADD COLUMN IF NOT EXISTS long_owner_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 3.0,
  ADD COLUMN IF NOT EXISTS long_driver_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 3.0,
  ADD COLUMN IF NOT EXISTS local_night_charge INTEGER NOT NULL DEFAULT 200,
  ADD COLUMN IF NOT EXISTS owner_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 3.0,
  ADD COLUMN IF NOT EXISTS driver_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 3.0,
  ADD COLUMN IF NOT EXISTS min_fee_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS min_fee INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS gst_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.0,
  ADD COLUMN IF NOT EXISTS wallet_min_balance INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS cancellation_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 10.0,
  ADD COLUMN IF NOT EXISTS cancellation_fee_cap INTEGER NOT NULL DEFAULT 100;

-- Update default config row
UPDATE public.fare_config
SET
  rate_per_hour = 125,
  t_board_rate_per_hour = 100,
  local_rate_per_hour = 108.33,
  local_t_board_rate_per_hour = 83.33,
  local_owner_fee_percent = 3.0,
  local_driver_fee_percent = 3.0,
  long_owner_fee_percent = 3.0,
  long_driver_fee_percent = 3.0,
  local_night_charge = 200,
  owner_fee_percent = 3.0,
  driver_fee_percent = 3.0,
  min_fee_enabled = true,
  min_fee = 10,
  gst_enabled = false,
  gst_rate = 18.0,
  wallet_min_balance = 100,
  cancellation_fee_percent = 10.0,
  cancellation_fee_cap = 100
WHERE id = 'default';

-- 2. Create driver_wallets table
CREATE TABLE IF NOT EXISTS public.driver_wallets (
  driver_id TEXT PRIMARY KEY,
  balance NUMERIC(10,2) NOT NULL DEFAULT 200.00,
  dues NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.driver_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "driver_wallets_read_own" ON public.driver_wallets;
CREATE POLICY "driver_wallets_read_own" ON public.driver_wallets
  FOR SELECT USING (auth.uid()::TEXT = driver_id OR EXISTS (
    SELECT 1 FROM public.users WHERE id = auth.uid()::TEXT AND role = 'admin'
  ));

DROP POLICY IF EXISTS "driver_wallets_update_all" ON public.driver_wallets;
CREATE POLICY "driver_wallets_update_all" ON public.driver_wallets
  FOR ALL USING (true);

-- 3. Create wallet_transactions table
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL,
  booking_id TEXT,
  amount NUMERIC(10,2) NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('credit', 'debit')),
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wallet_transactions_read_own" ON public.wallet_transactions;
CREATE POLICY "wallet_transactions_read_own" ON public.wallet_transactions
  FOR SELECT USING (auth.uid()::TEXT = driver_id OR EXISTS (
    SELECT 1 FROM public.users WHERE id = auth.uid()::TEXT AND role = 'admin'
  ));

DROP POLICY IF EXISTS "wallet_transactions_insert_all" ON public.wallet_transactions;
CREATE POLICY "wallet_transactions_insert_all" ON public.wallet_transactions
  FOR INSERT WITH CHECK (true);

-- 4. Extend bookings table with payment and settlement columns
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_mode TEXT DEFAULT 'mode_a_full',
  ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS owner_fee INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS driver_fee INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gst_amount INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_amount INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_amount INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cancellation_fee_charged INTEGER DEFAULT 0;

