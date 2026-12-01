-- ============================================================================
-- ActDrive Final Fare Engine Migration
-- Table: fare_config
-- Pure functions: compute_booking_fare
-- Triggers: enforce_booking_fare_on_insert_or_update
-- Updated RPCs: reschedule_booking, extend_booking_window, boost_booking_price
-- ============================================================================

-- 1. Create fare_config table
CREATE TABLE IF NOT EXISTS public.fare_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  local_own_day INTEGER NOT NULL DEFAULT 1300,
  local_t_day INTEGER NOT NULL DEFAULT 1000,
  long_own_day INTEGER NOT NULL DEFAULT 1500,
  long_t_day INTEGER NOT NULL DEFAULT 1200,
  night_charge INTEGER NOT NULL DEFAULT 500,
  night_start TEXT NOT NULL DEFAULT '21:00',
  night_end TEXT NOT NULL DEFAULT '06:00',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  app_fee INTEGER NOT NULL DEFAULT 39,
  secure_fee INTEGER NOT NULL DEFAULT 19,
  convenience_fee INTEGER NOT NULL DEFAULT 9,
  updated_at TIMESTAMPTZ DEFAULT now(),
  updated_by TEXT
);

-- Seed default configuration row
INSERT INTO public.fare_config (
  id, local_own_day, local_t_day, long_own_day, long_t_day,
  night_charge, night_start, night_end, timezone,
  app_fee, secure_fee, convenience_fee
) VALUES (
  'default', 1300, 1000, 1500, 1200,
  500, '21:00', '06:00', 'Asia/Kolkata',
  39, 19, 9
)
ON CONFLICT (id) DO NOTHING;

-- RLS for fare_config
ALTER TABLE public.fare_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fare_config_read" ON public.fare_config;
CREATE POLICY "fare_config_read" ON public.fare_config
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "fare_config_admin_write" ON public.fare_config;
CREATE POLICY "fare_config_admin_write" ON public.fare_config
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE id = auth.uid()::TEXT AND role = 'admin'
    )
  );

-- 2. Pure SQL Function: compute_booking_fare
CREATE OR REPLACE FUNCTION public.compute_booking_fare(
  p_trip_type TEXT,
  p_board_type TEXT,
  p_start_datetime TIMESTAMPTZ,
  p_end_datetime TIMESTAMPTZ,
  p_duration_hours NUMERIC DEFAULT 1,
  p_duration_days NUMERIC DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_cfg RECORD;
  v_day_rate INTEGER;
  v_driver_base INTEGER := 0;
  v_night_allowance INTEGER := 0;
  v_is_night_pickup BOOLEAN := FALSE;
  v_billed_days INTEGER := 1;
  v_driver_fare INTEGER := 0;
  v_total_payable INTEGER := 0;
  v_pickup_time TEXT;
  v_pickup_hour INTEGER;
  v_pickup_minute INTEGER;
  v_effective_start TIMESTAMPTZ;
  v_diff_seconds NUMERIC;
  v_formula TEXT := '';
  v_hours NUMERIC;
  v_is_t_board BOOLEAN := (p_board_type = 't_board');
  v_end TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_cfg FROM public.fare_config WHERE id = 'default';
  IF NOT FOUND THEN
    v_cfg := ROW('default', 1300, 1000, 1500, 1200, 500, '21:00', '06:00', 'Asia/Kolkata', 39, 19, 9, now(), NULL)::public.fare_config;
  END IF;

  v_end := COALESCE(p_end_datetime, p_start_datetime);

  -- 1. Pickup Time in Asia/Kolkata
  v_pickup_time := to_char(p_start_datetime AT TIME ZONE v_cfg.timezone, 'HH24:MI');
  v_pickup_hour := split_part(v_pickup_time, ':', 1)::INTEGER;
  v_pickup_minute := split_part(v_pickup_time, ':', 2)::INTEGER;

  -- Night window: >= 21:00 OR < 06:00
  IF (v_pickup_hour >= 21) OR (v_pickup_hour < 6) THEN
    v_is_night_pickup := TRUE;
    v_night_allowance := v_cfg.night_charge;
  END IF;

  -- 2. Base Calculation
  IF p_trip_type = 'one_way' THEN
    -- Local One-Way hourly: round(hours * day_rate / 12)
    v_day_rate := CASE WHEN v_is_t_board THEN v_cfg.local_t_day ELSE v_cfg.local_own_day END;
    v_hours := GREATEST(1, LEAST(12, COALESCE(p_duration_hours, 1)));
    v_driver_base := round((v_hours * v_day_rate)::NUMERIC / 12.0);
    v_formula := 'Local 1-way: round(' || v_hours || 'h * ₹' || v_day_rate || ' / 12) = ₹' || v_driver_base;
  ELSIF p_trip_type = 'local' THEN
    -- Local Day Duty (12h standard duty)
    v_day_rate := CASE WHEN v_is_t_board THEN v_cfg.local_t_day ELSE v_cfg.local_own_day END;
    v_billed_days := GREATEST(1, round(COALESCE(p_duration_days, 1)));
    v_driver_base := v_day_rate * v_billed_days;
    v_formula := 'Local duty: ' || v_billed_days || ' day(s) × ₹' || v_day_rate || ' = ₹' || v_driver_base;
  ELSE
    -- Outstation / Long Trip
    v_day_rate := CASE WHEN v_is_t_board THEN v_cfg.long_t_day ELSE v_cfg.long_own_day END;
    -- Pickup after 18:00 (6:00 PM) returning next day or later: charged as 2-day trip (₹3,000 for Own, ₹2,400 for T-Board) with 0 night allowance
    IF v_pickup_hour >= 18 AND (date_trunc('day', v_end AT TIME ZONE v_cfg.timezone) > date_trunc('day', p_start_datetime AT TIME ZONE v_cfg.timezone)) THEN
      v_is_night_pickup := FALSE;
      v_night_allowance := 0;
      v_billed_days := GREATEST(2, (date_trunc('day', v_end AT TIME ZONE v_cfg.timezone)::date - date_trunc('day', p_start_datetime AT TIME ZONE v_cfg.timezone)::date + 1));
    ELSIF NOT v_is_night_pickup THEN
      v_diff_seconds := GREATEST(0, EXTRACT(EPOCH FROM (v_end - p_start_datetime)));
      v_billed_days := GREATEST(1, ceil(v_diff_seconds / 86400.0)::INTEGER);
    ELSE
      -- Night drive effective start is next 06:00 AM IST
      IF v_pickup_hour >= 21 THEN
        v_effective_start := (date_trunc('day', p_start_datetime AT TIME ZONE v_cfg.timezone) + INTERVAL '1 day 6 hours') AT TIME ZONE v_cfg.timezone;
      ELSE
        v_effective_start := (date_trunc('day', p_start_datetime AT TIME ZONE v_cfg.timezone) + INTERVAL '6 hours') AT TIME ZONE v_cfg.timezone;
      END IF;
      v_diff_seconds := GREATEST(0, EXTRACT(EPOCH FROM (v_end - v_effective_start)));
      v_billed_days := GREATEST(1, ceil(v_diff_seconds / 86400.0)::INTEGER);
    END IF;
    v_driver_base := v_day_rate * v_billed_days;
    v_formula := 'Outstation: ' || v_billed_days || ' day(s) × ₹' || v_day_rate || ' = ₹' || v_driver_base;
  END IF;

  v_driver_fare := v_driver_base + v_night_allowance;
  v_total_payable := v_driver_fare + (v_cfg.app_fee + v_cfg.secure_fee + v_cfg.convenience_fee);

  RETURN jsonb_build_object(
    'driverBase', v_driver_base,
    'nightAllowance', v_night_allowance,
    'isNightPickup', v_is_night_pickup,
    'billedDays', v_billed_days,
    'driverFare', v_driver_fare,
    'driverPay', v_driver_fare,
    'applicationFee', v_cfg.app_fee,
    'secureFee', v_cfg.secure_fee,
    'convenienceFee', v_cfg.convenience_fee,
    'totalPayable', v_total_payable,
    'price', v_total_payable,
    'formula', v_formula,
    'driverAllowance', v_night_allowance,
    'baseFare', v_driver_base
  );
END;
$$;

-- 3. Trigger Function: enforce_booking_fare
CREATE OR REPLACE FUNCTION public.trg_enforce_booking_fare()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_fare JSONB;
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
BEGIN
  -- Do not alter completed or cancelled bookings
  IF NEW.status IN ('completed', 'cancelled') THEN
    RETURN NEW;
  END IF;

  -- If booking was boosted and dates/trip-type did not change, preserve boost
  IF TG_OP = 'UPDATE' AND (NEW.fare_summary->>'isBoosted')::BOOLEAN IS TRUE THEN
    IF NEW.start_datetime = OLD.start_datetime AND
       NEW.end_datetime = OLD.end_datetime AND
       NEW.trip_type = OLD.trip_type AND
       COALESCE(NEW.board_type, 'own') = COALESCE(OLD.board_type, 'own') THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Parse start and end timestamps
  v_start := public.parse_booking_pickup_time(NEW.start_datetime, NEW.date, NEW.time);
  IF v_start IS NULL THEN
    v_start := timezone('utc'::text, now());
  END IF;

  IF NEW.estimated_end_datetime IS NOT NULL THEN
    v_end := NEW.estimated_end_datetime;
  ELSIF NEW.end_datetime IS NOT NULL THEN
    v_end := public.parse_booking_pickup_time(NEW.end_datetime, NEW.date, NEW.time);
  ELSE
    v_end := v_start;
  END IF;

  -- Compute fare using pure function
  v_fare := public.compute_booking_fare(
    COALESCE(NEW.trip_type, 'local'),
    COALESCE(NEW.board_type, 'own'),
    v_start,
    v_end,
    COALESCE(NEW.duration_hours, 1),
    COALESCE(NEW.duration_days, 1)
  );

  -- Overwrite fare numbers to prevent client-side tampering
  NEW.price := (v_fare->>'price')::NUMERIC;
  NEW.driver_pay := (v_fare->>'driverPay')::NUMERIC;
  NEW.total_pay := NEW.driver_pay;
  NEW.fare_summary := v_fare;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_booking_fare ON public.bookings;
CREATE TRIGGER trg_enforce_booking_fare
  BEFORE INSERT OR UPDATE OF trip_type, board_type, start_datetime, end_datetime, date, time, duration_hours, duration_days
  ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_enforce_booking_fare();

-- 4. Update reschedule_booking to recompute fare
CREATE OR REPLACE FUNCTION public.reschedule_booking(
  p_booking_id TEXT,
  p_new_start_datetime TEXT,
  p_new_end_datetime TEXT,
  p_actor_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_actor_id);
  v_booking RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_new_pickup_time TIMESTAMPTZ;
  v_new_end_time TIMESTAMPTZ;
  v_new_date TEXT;
  v_new_time TEXT;
  v_new_fare JSONB;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  IF v_booking.owner_id != v_caller AND NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = v_caller AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or admin can reschedule';
  END IF;

  IF v_booking.status != 'expired' AND v_booking.status != 'open' THEN
    RAISE EXCEPTION 'Only expired or open bookings can be rescheduled (current: %)', v_booking.status;
  END IF;

  v_new_date := substring(p_new_start_datetime from 1 for 10);
  v_new_time := substring(p_new_start_datetime from 12 for 5);
  v_new_pickup_time := public.parse_booking_pickup_time(p_new_start_datetime, v_new_date, v_new_time);

  IF v_new_pickup_time IS NULL OR v_new_pickup_time <= v_now THEN
    RAISE EXCEPTION 'New pickup date and time must be in the future';
  END IF;

  IF p_new_end_datetime IS NOT NULL THEN
    v_new_end_time := public.parse_booking_pickup_time(p_new_end_datetime, substring(p_new_end_datetime from 1 for 10), substring(p_new_end_datetime from 12 for 5));
  ELSE
    v_new_end_time := v_new_pickup_time;
  END IF;

  -- Recompute fare for rescheduled times
  v_new_fare := public.compute_booking_fare(
    COALESCE(v_booking.trip_type, 'local'),
    COALESCE(v_booking.board_type, 'own'),
    v_new_pickup_time,
    v_new_end_time,
    COALESCE(v_booking.duration_hours, 1),
    COALESCE(v_booking.duration_days, 1)
  );

  UPDATE public.bookings
  SET
    status = 'open',
    start_datetime = p_new_start_datetime,
    end_datetime = COALESCE(p_new_end_datetime, p_new_start_datetime),
    date = v_new_date,
    time = v_new_time,
    priority = 'normal',
    is_urgent = false,
    escalation_level = 0,
    price = (v_new_fare->>'price')::NUMERIC,
    driver_pay = (v_new_fare->>'driverPay')::NUMERIC,
    total_pay = (v_new_fare->>'driverPay')::NUMERIC,
    fare_summary = v_new_fare,
    reopened_at = v_now,
    updated_at = v_now
  WHERE id = p_booking_id;

  INSERT INTO public.notifications (
    user_id,
    title,
    message,
    type,
    booking_id,
    data,
    created_at
  ) VALUES (
    'all_drivers',
    '📅 Rescheduled Ride Available!',
    'Booking #' || p_booking_id || ' in ' || COALESCE(v_booking.city, 'your area') || ' was rescheduled for ' || v_new_date || ' at ' || v_new_time || '. Tap to accept.',
    'reopened_booking',
    p_booking_id,
    jsonb_build_object(
      'bookingId', p_booking_id,
      'date', v_new_date,
      'time', v_new_time,
      'price', (v_new_fare->>'price')::NUMERIC,
      'driverPay', (v_new_fare->>'driverPay')::NUMERIC,
      'priority', 'normal'
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'new_status', 'open',
    'new_start_datetime', p_new_start_datetime,
    'driver_pay', (v_new_fare->>'driverPay')::NUMERIC,
    'price', (v_new_fare->>'price')::NUMERIC
  );
END;
$$;

-- 5. Update extend_booking_window to recompute fare
CREATE OR REPLACE FUNCTION public.extend_booking_window(
  p_booking_id TEXT,
  p_extra_hours NUMERIC,
  p_actor_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_actor_id);
  v_booking RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_current_pickup TIMESTAMPTZ;
  v_new_pickup TIMESTAMPTZ;
  v_new_start_dt TEXT;
  v_new_date TEXT;
  v_new_time TEXT;
  v_new_fare JSONB;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  IF p_extra_hours <= 0 OR p_extra_hours > 6 THEN
    RAISE EXCEPTION 'Extra hours must be between 1 and 6 hours';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  IF v_booking.owner_id != v_caller AND NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = v_caller AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or admin can extend booking window';
  END IF;

  IF v_booking.status != 'expired' AND v_booking.status != 'open' THEN
    RAISE EXCEPTION 'Only expired or open bookings can be extended';
  END IF;

  v_current_pickup := public.parse_booking_pickup_time(v_booking.start_datetime, v_booking.date, v_booking.time);
  IF v_current_pickup IS NULL OR v_current_pickup < v_now THEN
    v_new_pickup := v_now + (p_extra_hours || ' hours')::INTERVAL;
  ELSE
    v_new_pickup := v_current_pickup + (p_extra_hours || ' hours')::INTERVAL;
  END IF;

  v_new_start_dt := to_char(v_new_pickup AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI');
  v_new_date := substring(v_new_start_dt from 1 for 10);
  v_new_time := substring(v_new_start_dt from 12 for 5);

  -- Recompute fare for updated pickup window
  v_new_fare := public.compute_booking_fare(
    COALESCE(v_booking.trip_type, 'local'),
    COALESCE(v_booking.board_type, 'own'),
    v_new_pickup,
    v_new_pickup,
    COALESCE(v_booking.duration_hours, 1),
    COALESCE(v_booking.duration_days, 1)
  );

  UPDATE public.bookings
  SET
    status = 'open',
    start_datetime = v_new_start_dt,
    end_datetime = v_new_start_dt,
    date = v_new_date,
    time = v_new_time,
    escalation_level = 0,
    price = (v_new_fare->>'price')::NUMERIC,
    driver_pay = (v_new_fare->>'driverPay')::NUMERIC,
    total_pay = (v_new_fare->>'driverPay')::NUMERIC,
    fare_summary = v_new_fare,
    reopened_at = v_now,
    updated_at = v_now
  WHERE id = p_booking_id;

  INSERT INTO public.notifications (
    user_id,
    title,
    message,
    type,
    booking_id,
    data,
    created_at
  ) VALUES (
    'all_drivers',
    '⏳ Booking Window Extended!',
    'Booking #' || p_booking_id || ' pickup extended by ' || p_extra_hours || 'h (new time: ' || v_new_time || '). Tap to accept.',
    'reopened_booking',
    p_booking_id,
    jsonb_build_object(
      'bookingId', p_booking_id,
      'date', v_new_date,
      'time', v_new_time,
      'price', (v_new_fare->>'price')::NUMERIC,
      'driverPay', (v_new_fare->>'driverPay')::NUMERIC
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'new_status', 'open',
    'new_start_datetime', v_new_start_dt,
    'extra_hours', p_extra_hours,
    'price', (v_new_fare->>'price')::NUMERIC,
    'driver_pay', (v_new_fare->>'driverPay')::NUMERIC
  );
END;
$$;

-- 6. Update boost_booking_price
CREATE OR REPLACE FUNCTION public.boost_booking_price(
  p_booking_id TEXT,
  p_new_driver_pay NUMERIC,
  p_actor_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_actor_id);
  v_booking RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_fixed_fees NUMERIC := 67;
  v_new_price NUMERIC;
  v_new_fare_summary JSONB;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  IF v_booking.owner_id != v_caller AND NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = v_caller AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or admin can boost booking price';
  END IF;

  IF v_booking.status != 'expired' AND v_booking.status != 'open' THEN
    RAISE EXCEPTION 'Only expired or open bookings can be boosted (current: %)', v_booking.status;
  END IF;

  IF p_new_driver_pay <= v_booking.driver_pay THEN
    RAISE EXCEPTION 'Boosted driver pay must be greater than current pay (₹%)', v_booking.driver_pay;
  END IF;

  v_new_price := p_new_driver_pay + v_fixed_fees;
  v_new_fare_summary := COALESCE(v_booking.fare_summary, '{}'::JSONB) || jsonb_build_object(
    'driverFare', p_new_driver_pay,
    'driverPay', p_new_driver_pay,
    'applicationFee', 39,
    'secureFee', 19,
    'convenienceFee', 9,
    'totalPayable', v_new_price,
    'price', v_new_price,
    'isBoosted', true,
    'boostedAt', v_now
  );

  UPDATE public.bookings
  SET
    status = 'open',
    driver_pay = p_new_driver_pay,
    total_pay = p_new_driver_pay,
    price = v_new_price,
    fare_summary = v_new_fare_summary,
    priority = 'high',
    reopened_at = v_now,
    updated_at = v_now
  WHERE id = p_booking_id;

  INSERT INTO public.notifications (
    user_id,
    title,
    message,
    type,
    booking_id,
    data,
    created_at
  ) VALUES (
    'all_drivers',
    '🚀 Price Boosted on Ride #' || p_booking_id || '!',
    'Owner boosted driver pay to ₹' || p_new_driver_pay || ' for trip in ' || COALESCE(v_booking.city, 'your area') || ' (' || v_booking.pickup_area || ' ➔ ' || v_booking.dropoff_area || '). Tap to accept now!',
    'high_priority_ride',
    p_booking_id,
    jsonb_build_object(
      'bookingId', p_booking_id,
      'driverPay', p_new_driver_pay,
      'price', v_new_price,
      'priority', 'high'
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'open',
    'driver_pay', p_new_driver_pay,
    'price', v_new_price
  );
END;
$$;

