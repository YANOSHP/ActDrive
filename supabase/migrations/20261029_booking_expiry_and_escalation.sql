-- ==============================================================================
-- Migration: Booking Expiry, Escalation, Owner Recovery Actions & Analytics
-- File: supabase/migrations/20261029_booking_expiry_and_escalation.sql
-- ==============================================================================

-- 1. Helper function: Robust pickup time parsing with Asia/Kolkata (IST) timezone
CREATE OR REPLACE FUNCTION public.parse_booking_pickup_time(
  p_start_datetime TEXT,
  p_date TEXT,
  p_time TEXT
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean_dt TEXT;
  v_date TEXT;
  v_time TEXT;
BEGIN
  -- 1. If start_datetime already contains timezone offset (+05:30 or Z)
  IF p_start_datetime IS NOT NULL AND p_start_datetime ~ '([+-]\d{2}:?\d{2}|Z)$' THEN
    BEGIN
      RETURN p_start_datetime::TIMESTAMPTZ;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END IF;
  END IF;

  -- 2. If start_datetime is YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss, treat as Asia/Kolkata
  IF p_start_datetime IS NOT NULL AND length(trim(p_start_datetime)) >= 16 THEN
    BEGIN
      v_clean_dt := substring(trim(p_start_datetime) from 1 for 19);
      v_clean_dt := replace(v_clean_dt, 'T', ' ');
      IF length(v_clean_dt) = 16 THEN
        v_clean_dt := v_clean_dt || ':00';
      END IF;
      RETURN (v_clean_dt::TIMESTAMP AT TIME ZONE 'Asia/Kolkata');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END IF;
  END IF;

  -- 3. Fallback to p_date and p_time in Asia/Kolkata
  v_date := COALESCE(NULLIF(trim(p_date), ''), '1970-01-01');
  v_time := COALESCE(NULLIF(trim(p_time), ''), '00:00');
  IF length(v_time) = 5 THEN
    v_time := v_time || ':00';
  END IF;

  BEGIN
    RETURN ((v_date || ' ' || v_time)::TIMESTAMP AT TIME ZONE 'Asia/Kolkata');
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
END;
$$;

-- 2. Extend public.bookings table for escalation level and status constraints
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS escalation_level SMALLINT DEFAULT 0;

-- Update status check constraint to include 'expired'
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_status_check'
  ) THEN
    ALTER TABLE public.bookings DROP CONSTRAINT bookings_status_check;
  END IF;
  
  ALTER TABLE public.bookings
    ADD CONSTRAINT bookings_status_check
    CHECK (status IN ('open', 'booked', 'started', 'completed', 'cancelled', 'cancel_requested', 'expired'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 3. Analytics Table: booking_expiry_log
CREATE TABLE IF NOT EXISTS public.booking_expiry_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id TEXT NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  city TEXT NOT NULL,
  pickup_area TEXT NOT NULL,
  start_datetime TEXT NOT NULL,
  car_type TEXT NOT NULL,
  board_type TEXT,
  priority_at_expiry TEXT,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.booking_expiry_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow read on booking_expiry_log for admin"
  ON public.booking_expiry_log
  FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid()::TEXT AND role = 'admin')
  );

-- 4. Analytics View: vw_booking_expiry_analytics
CREATE OR REPLACE VIEW public.vw_booking_expiry_analytics AS
SELECT
  city,
  pickup_area,
  EXTRACT(HOUR FROM public.parse_booking_pickup_time(start_datetime, '', '')) AS pickup_hour,
  COUNT(*) AS total_expired,
  COUNT(DISTINCT booking_id) AS unique_bookings_expired,
  MAX(created_at) AS last_expiry_at
FROM public.booking_expiry_log
GROUP BY
  city,
  pickup_area,
  EXTRACT(HOUR FROM public.parse_booking_pickup_time(start_datetime, '', ''))
ORDER BY total_expired DESC;

-- 5. Auto-Expire Job: expire_unaccepted_bookings()
CREATE OR REPLACE FUNCTION public.expire_unaccepted_bookings()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_count INTEGER := 0;
  v_rec RECORD;
  v_pickup_time TIMESTAMPTZ;
BEGIN
  -- Select open bookings whose scheduled pickup time is past now()
  FOR v_rec IN
    SELECT
      b.id,
      b.owner_id,
      b.city,
      b.pickup_area,
      b.dropoff_area,
      b.start_datetime,
      b.date,
      b.time,
      b.car_type,
      b.board_type,
      b.priority
    FROM public.bookings b
    WHERE b.status = 'open'
      AND public.parse_booking_pickup_time(b.start_datetime, b.date, b.time) < v_now
    FOR UPDATE SKIP LOCKED
  LOOP
    -- 1. Mark booking as expired
    UPDATE public.bookings
    SET
      status = 'expired',
      updated_at = v_now
    WHERE id = v_rec.id;

    -- 2. Populate analytics log
    INSERT INTO public.booking_expiry_log (
      booking_id,
      city,
      pickup_area,
      start_datetime,
      car_type,
      board_type,
      priority_at_expiry,
      created_at
    ) VALUES (
      v_rec.id,
      COALESCE(v_rec.city, ''),
      COALESCE(v_rec.pickup_area, ''),
      COALESCE(v_rec.start_datetime, v_rec.date || 'T' || v_rec.time),
      COALESCE(v_rec.car_type, 'sedan'),
      v_rec.board_type,
      v_rec.priority,
      v_now
    );

    -- 3. In-app notification for the owner
    INSERT INTO public.notifications (
      user_id,
      title,
      message,
      type,
      booking_id,
      data,
      created_at
    ) VALUES (
      v_rec.owner_id,
      'Ride Expired – No Driver Accepted',
      'No driver accepted your booking for ' || v_rec.date || ' at ' || v_rec.time || '. You can reschedule, extend the window, or boost the price.',
      'booking_expired',
      v_rec.id,
      jsonb_build_object(
        'bookingId', v_rec.id,
        'date', v_rec.date,
        'time', v_rec.time,
        'city', v_rec.city,
        'pickupArea', v_rec.pickup_area,
        'dropoffArea', v_rec.dropoffArea,
        'reason', 'no_driver_accepted'
      ),
      v_now
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 6. Escalation Function: escalate_open_bookings()
CREATE OR REPLACE FUNCTION public.escalate_open_bookings()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_count INTEGER := 0;
  v_rec RECORD;
  v_pickup_time TIMESTAMPTZ;
  v_created_time TIMESTAMPTZ;
  v_total_sec NUMERIC;
  v_elapsed_sec NUMERIC;
  v_ratio NUMERIC;
BEGIN
  FOR v_rec IN
    SELECT
      b.id,
      b.owner_id,
      b.city,
      b.pickup_area,
      b.dropoff_area,
      b.start_datetime,
      b.date,
      b.time,
      b.driver_pay,
      b.created_at,
      b.priority,
      b.is_urgent,
      COALESCE(b.escalation_level, 0) AS escalation_level,
      COALESCE(b.excluded_driver_ids, '{}'::TEXT[]) AS excluded_driver_ids
    FROM public.bookings b
    WHERE b.status = 'open'
    FOR UPDATE SKIP LOCKED
  LOOP
    v_pickup_time := public.parse_booking_pickup_time(v_rec.start_datetime, v_rec.date, v_rec.time);
    v_created_time := v_rec.created_at;

    IF v_pickup_time IS NOT NULL AND v_pickup_time > v_created_time AND v_pickup_time > v_now THEN
      v_total_sec := EXTRACT(EPOCH FROM (v_pickup_time - v_created_time));
      v_elapsed_sec := EXTRACT(EPOCH FROM (v_now - v_created_time));

      IF v_total_sec > 0 THEN
        v_ratio := v_elapsed_sec / v_total_sec;

        -- Level 2 (75% elapsed, 25% remaining): Escalate to Urgent
        IF v_ratio >= 0.75 AND v_rec.escalation_level < 2 THEN
          UPDATE public.bookings
          SET
            priority = 'urgent',
            is_urgent = true,
            escalation_level = 2,
            updated_at = v_now
          WHERE id = v_rec.id;

          -- Notify city drivers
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
            '🔥 URGENT Ride Alert!',
            'Urgent booking #' || v_rec.id || ' in ' || COALESCE(v_rec.city, 'your area') || ' (' || v_rec.pickup_area || ' → ' || v_rec.dropoff_area || ') starts soon! Earn ₹' || v_rec.driver_pay || '.',
            'urgent_booking',
            v_rec.id,
            jsonb_build_object(
              'bookingId', v_rec.id,
              'city', v_rec.city,
              'pickupArea', v_rec.pickup_area,
              'dropoffArea', v_rec.dropoff_area,
              'driverPay', v_rec.driver_pay,
              'priority', 'urgent',
              'excludedDriverIds', v_rec.excluded_driver_ids
            ),
            v_now
          );

          -- Notify owner suggesting a price boost
          INSERT INTO public.notifications (
            user_id,
            title,
            message,
            type,
            booking_id,
            data,
            created_at
          ) VALUES (
            v_rec.owner_id,
            '⚡ Boost Fare to Find Drivers',
            'Your booking for ' || v_rec.date || ' at ' || v_rec.time || ' has not been accepted yet. You can boost the driver pay from your booking details to attract nearby drivers instantly.',
            'booking_escalated',
            v_rec.id,
            jsonb_build_object(
              'bookingId', v_rec.id,
              'date', v_rec.date,
              'time', v_rec.time,
              'level', 2,
              'suggestAction', 'boost_price'
            ),
            v_now
          );

          v_count := v_count + 1;

        -- Level 1 (50% elapsed): Escalate to High Priority
        ELSIF v_ratio >= 0.50 AND v_rec.escalation_level < 1 THEN
          UPDATE public.bookings
          SET
            priority = 'high',
            escalation_level = 1,
            updated_at = v_now
          WHERE id = v_rec.id;

          -- Push notification to city drivers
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
            '⚡ High Priority Ride Available!',
            'High-priority booking #' || v_rec.id || ' in ' || COALESCE(v_rec.city, 'your area') || ' (' || v_rec.pickup_area || ' → ' || v_rec.dropoff_area || ') · Earn ₹' || v_rec.driver_pay || '.',
            'high_priority_ride',
            v_rec.id,
            jsonb_build_object(
              'bookingId', v_rec.id,
              'city', v_rec.city,
              'pickupArea', v_rec.pickup_area,
              'dropoffArea', v_rec.dropoff_area,
              'driverPay', v_rec.driver_pay,
              'priority', 'high',
              'excludedDriverIds', v_rec.excluded_driver_ids
            ),
            v_now
          );

          v_count := v_count + 1;
        END IF;
      END IF;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 7. Combined Cron Runner for pg_cron
CREATE OR REPLACE FUNCTION public.cron_booking_lifecycle_runner()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  PERFORM public.expire_unaccepted_bookings();
  PERFORM public.escalate_open_bookings();
END;
$$;

-- Schedule with pg_cron if extension is available
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    -- Remove any previous schedules if existing
    PERFORM cron.unschedule('actdrive-booking-lifecycle');
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule(
      'actdrive-booking-lifecycle',
      '* * * * *',
      'SELECT public.cron_booking_lifecycle_runner();'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 8. Owner Recovery Action RPCs (SECURITY DEFINER with Owner Auth Validation)

-- RPC 1: Reschedule Booking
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
  v_new_date TEXT;
  v_new_time TEXT;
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
    reopened_at = v_now,
    updated_at = v_now
  WHERE id = p_booking_id;

  -- Notify city drivers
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
      'city', v_booking.city,
      'pickupArea', v_booking.pickup_area,
      'dropoffArea', v_booking.dropoff_area
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'open',
    'date', v_new_date,
    'time', v_new_time
  );
END;
$$;

-- RPC 2: Extend Booking Window (+1h or +2h)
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

  -- Base the new pickup time on either current pickup time or now() + extra hours
  v_current_pickup := public.parse_booking_pickup_time(v_booking.start_datetime, v_booking.date, v_booking.time);
  IF v_current_pickup IS NULL OR v_current_pickup < v_now THEN
    v_new_pickup := v_now + (p_extra_hours || ' hours')::INTERVAL;
  ELSE
    v_new_pickup := v_current_pickup + (p_extra_hours || ' hours')::INTERVAL;
  END IF;

  -- Format into local IST string
  v_new_start_dt := to_char(v_new_pickup AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI');
  v_new_date := substring(v_new_start_dt from 1 for 10);
  v_new_time := substring(v_new_start_dt from 12 for 5);

  UPDATE public.bookings
  SET
    status = 'open',
    start_datetime = v_new_start_dt,
    end_datetime = v_new_start_dt,
    date = v_new_date,
    time = v_new_time,
    escalation_level = 0,
    reopened_at = v_now,
    updated_at = v_now
  WHERE id = p_booking_id;

  -- Notify drivers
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
    '⏳ Extended Booking Window Available!',
    'Booking #' || p_booking_id || ' in ' || COALESCE(v_booking.city, 'your area') || ' was extended by +' || p_extra_hours || 'h (New pickup: ' || v_new_date || ' ' || v_new_time || '). Tap to accept.',
    'reopened_booking',
    p_booking_id,
    jsonb_build_object(
      'bookingId', p_booking_id,
      'date', v_new_date,
      'time', v_new_time,
      'city', v_booking.city,
      'pickupArea', v_booking.pickup_area,
      'dropoffArea', v_booking.dropoff_area
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'open',
    'date', v_new_date,
    'time', v_new_time,
    'extra_hours', p_extra_hours
  );
END;
$$;

-- RPC 3: Boost Booking Price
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
  v_pickup_time TIMESTAMPTZ;
  v_fixed_fees NUMERIC := 67; -- 39 (app) + 19 (secure) + 9 (convenience)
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
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or admin can boost fare';
  END IF;

  IF p_new_driver_pay <= v_booking.driver_pay THEN
    RAISE EXCEPTION 'Boosted driver pay must be greater than current pay (₹%)', v_booking.driver_pay;
  END IF;

  v_pickup_time := public.parse_booking_pickup_time(v_booking.start_datetime, v_booking.date, v_booking.time);
  IF v_pickup_time IS NULL OR v_pickup_time <= v_now THEN
    RAISE EXCEPTION 'Booking pickup time has already passed. Please reschedule the trip first before boosting the fare.';
  END IF;

  v_new_price := p_new_driver_pay + v_fixed_fees;
  v_new_fare_summary := COALESCE(v_booking.fare_summary, '{}'::JSONB) || jsonb_build_object(
    'driverFare', p_new_driver_pay,
    'applicationFee', 39,
    'secureFee', 19,
    'convenienceFee', 9,
    'totalPayable', v_new_price,
    'isBoosted', true,
    'boostedAt', v_now
  );

  UPDATE public.bookings
  SET
    status = 'open',
    driver_pay = p_new_driver_pay,
    price = v_new_price,
    fare_summary = v_new_fare_summary,
    priority = 'high',
    escalation_level = 0,
    reopened_at = v_now,
    updated_at = v_now
  WHERE id = p_booking_id;

  -- Notify drivers about fare boost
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
    '💰 Price Boosted on Ride #' || p_booking_id || '!',
    'Owner boosted driver pay to ₹' || p_new_driver_pay || ' for trip in ' || COALESCE(v_booking.city, 'your area') || ' (' || v_booking.pickup_area || ' → ' || v_booking.dropoff_area || '). Tap to accept now!',
    'high_priority_ride',
    p_booking_id,
    jsonb_build_object(
      'bookingId', p_booking_id,
      'driverPay', p_new_driver_pay,
      'price', v_new_price,
      'priority', 'high',
      'city', v_booking.city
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

-- RPC 4: Cancel Expired Booking (No penalty)
CREATE OR REPLACE FUNCTION public.cancel_expired_booking(
  p_booking_id TEXT,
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
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or admin can cancel';
  END IF;

  IF v_booking.status != 'expired' AND v_booking.status != 'open' THEN
    RAISE EXCEPTION 'Only expired or open bookings can be closed via this method';
  END IF;

  UPDATE public.bookings
  SET
    status = 'cancelled',
    cancelled_by = 'owner',
    cancelled_by_id = v_caller,
    cancel_reason = 'No driver accepted',
    cancelled_at = v_now,
    updated_at = v_now
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'cancelled'
  );
END;
$$;

-- RPC 5: Admin Assign Driver
CREATE OR REPLACE FUNCTION public.admin_assign_driver(
  p_booking_id TEXT,
  p_driver_id TEXT,
  p_actor_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_actor_id);
  v_is_admin BOOLEAN;
  v_booking RECORD;
  v_driver RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  -- Verify admin role
  SELECT (role = 'admin') INTO v_is_admin
  FROM public.users
  WHERE id = v_caller;

  IF v_is_admin IS NOT TRUE THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can manually assign drivers';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  IF v_booking.status NOT IN ('open', 'expired') THEN
    RAISE EXCEPTION 'Booking #% is in status % and cannot be assigned', p_booking_id, v_booking.status;
  END IF;

  -- Fetch driver details
  SELECT id, name, phone INTO v_driver
  FROM public.users
  WHERE id = p_driver_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver user #% not found', p_driver_id;
  END IF;

  -- Update booking
  UPDATE public.bookings
  SET
    status = 'booked',
    driver_id = p_driver_id,
    driver_name = v_driver.name,
    driver_phone = v_driver.phone,
    updated_at = v_now
  WHERE id = p_booking_id;

  -- Notify owner
  INSERT INTO public.notifications (
    user_id,
    title,
    message,
    type,
    booking_id,
    data,
    created_at
  ) VALUES (
    v_booking.owner_id,
    'Driver Assigned by Admin 🚘',
    'An ActDrive administrator has assigned ' || COALESCE(v_driver.name, 'a verified driver') || ' to your booking #' || p_booking_id || '.',
    'driver_accepted',
    p_booking_id,
    jsonb_build_object(
      'bookingId', p_booking_id,
      'driverId', p_driver_id,
      'driverName', v_driver.name,
      'driverPhone', v_driver.phone
    ),
    v_now
  );

  -- Notify driver
  INSERT INTO public.notifications (
    user_id,
    title,
    message,
    type,
    booking_id,
    data,
    created_at
  ) VALUES (
    p_driver_id,
    'Trip Assigned to You! 📋',
    'Administrator assigned you to booking #' || p_booking_id || ' for ' || v_booking.owner_name || ' on ' || v_booking.date || ' at ' || v_booking.time || '.',
    'driver_accepted',
    p_booking_id,
    jsonb_build_object(
      'bookingId', p_booking_id,
      'ownerName', v_booking.owner_name
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'booked',
    'driver_id', p_driver_id,
    'driver_name', v_driver.name
  );
END;
$$;

-- 9. Hardened accept_booking RPC: Reject expired and past bookings
CREATE OR REPLACE FUNCTION public.accept_booking(
  p_booking_id TEXT,
  p_driver_id TEXT,
  p_driver_name TEXT,
  p_driver_phone TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking RECORD;
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_driver_id);
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
  v_pickup_time TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  -- 1. Must be open
  IF v_booking.status != 'open' THEN
    IF v_booking.status = 'expired' THEN
      RAISE EXCEPTION 'Booking #% has expired because its scheduled pickup time has passed.', p_booking_id;
    ELSE
      RAISE EXCEPTION 'Booking #% is no longer open (status: %)', p_booking_id, v_booking.status;
    END IF;
  END IF;

  -- 2. Reject if pickup time is in the past
  v_pickup_time := public.parse_booking_pickup_time(v_booking.start_datetime, v_booking.date, v_booking.time);
  IF v_pickup_time IS NOT NULL AND v_pickup_time < v_now THEN
    -- Auto-transition to expired on attempted stale acceptance
    UPDATE public.bookings
    SET status = 'expired', updated_at = v_now
    WHERE id = p_booking_id;

    RAISE EXCEPTION 'Booking #% has expired because its scheduled pickup time has passed.', p_booking_id;
  END IF;

  -- 3. Prevent excluded drivers (e.g. who previously cancelled)
  IF v_booking.excluded_driver_ids IS NOT NULL AND v_caller = ANY(v_booking.excluded_driver_ids) THEN
    RAISE EXCEPTION 'You cannot accept this trip because you previously cancelled it.';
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
$$;

