-- ============================================================================
-- Migration: Fix Owner Cancel, Reschedule, Expired Cancel & Modify Trip
-- 1. Ensure columns exist on public.bookings and public.bookings_private
-- 2. Provide SECURITY DEFINER RPCs for atomic operations with trigger bypass
-- ============================================================================

-- 1. Add missing columns safely
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_by_id TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS last_modified_by_owner_at TIMESTAMPTZ;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS last_modified_changes TEXT[];
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS escalation_level INTEGER DEFAULT 0;

ALTER TABLE public.bookings_private ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now());

-- 2. SECURITY DEFINER RPC: cancel_booking_by_owner
CREATE OR REPLACE FUNCTION public.cancel_booking_by_owner(
  p_booking_id TEXT,
  p_cancel_reason TEXT DEFAULT 'Cancelled by owner',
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
  v_assigned_driver_id TEXT;
  v_reason TEXT := COALESCE(NULLIF(trim(p_cancel_reason), ''), 'Cancelled by owner');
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
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or admin can cancel this booking';
  END IF;

  IF v_booking.status NOT IN ('open', 'booked', 'expired') THEN
    RAISE EXCEPTION 'Cannot cancel booking in "%" status. Only open, booked, or expired rides can be cancelled.', v_booking.status;
  END IF;

  v_assigned_driver_id := v_booking.driver_id;

  PERFORM set_config('actdrive.in_rpc', 'true', true);

  UPDATE public.bookings
  SET
    status = 'cancelled',
    cancelled_by = 'owner',
    cancelled_by_id = v_caller,
    cancel_reason = v_reason,
    cancelled_at = v_now,
    updated_at = v_now,
    fare_summary = COALESCE(v_booking.fare_summary, '{}'::jsonb) || jsonb_build_object(
      'cancellation', jsonb_build_object(
        'cancelledBy', 'owner',
        'cancelledById', v_caller,
        'cancelReason', v_reason,
        'cancelledAt', v_now
      )
    )
  WHERE id = p_booking_id;

  IF v_assigned_driver_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      id, user_id, title, message, type, booking_id, read, created_at, data
    ) VALUES (
      'notif-' || extract(epoch from now())::bigint || '-' || substr(md5(random()::text), 1, 6),
      v_assigned_driver_id,
      'Booking #' || p_booking_id || ' Cancelled by Owner',
      'The car owner has cancelled booking #' || p_booking_id || '.',
      'ride_cancelled',
      p_booking_id,
      false,
      v_now,
      jsonb_build_object('bookingId', p_booking_id, 'cancelledBy', 'owner')
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'cancelled'
  );
END;
$$;

-- 3. SECURITY DEFINER RPC: cancel_expired_booking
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

  IF v_booking.status NOT IN ('expired', 'open') THEN
    RAISE EXCEPTION 'Only expired or open bookings can be closed via this method';
  END IF;

  PERFORM set_config('actdrive.in_rpc', 'true', true);

  UPDATE public.bookings
  SET
    status = 'cancelled',
    cancelled_by = 'owner',
    cancelled_by_id = v_caller,
    cancel_reason = 'No driver accepted (expired)',
    cancelled_at = v_now,
    updated_at = v_now,
    fare_summary = COALESCE(v_booking.fare_summary, '{}'::jsonb) || jsonb_build_object(
      'cancellation', jsonb_build_object(
        'cancelledBy', 'owner',
        'cancelledById', v_caller,
        'cancelReason', 'No driver accepted (expired)',
        'cancelledAt', v_now
      )
    )
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'cancelled'
  );
END;
$$;

-- 4. SECURITY DEFINER RPC: reschedule_booking
CREATE OR REPLACE FUNCTION public.reschedule_booking(
  p_booking_id TEXT,
  p_new_start_datetime TEXT,
  p_new_end_datetime TEXT DEFAULT NULL,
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
  v_new_start TIMESTAMPTZ;
  v_new_end TIMESTAMPTZ;
  v_duration INTERVAL;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_date_str TEXT;
  v_time_str TEXT;
  v_updated_fare JSONB;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  BEGIN
    v_new_start := p_new_start_datetime::TIMESTAMPTZ;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Invalid start datetime format: %', p_new_start_datetime;
  END;

  IF v_new_start <= v_now THEN
    RAISE EXCEPTION 'New pickup date and time must be in the future';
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

  IF v_booking.status NOT IN ('expired', 'open') THEN
    RAISE EXCEPTION 'Cannot reschedule ride in "%" status. Only expired or open rides can be rescheduled.', v_booking.status;
  END IF;

  IF p_new_end_datetime IS NOT NULL THEN
    v_new_end := p_new_end_datetime::TIMESTAMPTZ;
  ELSE
    IF v_booking.end_datetime IS NOT NULL AND v_booking.start_datetime IS NOT NULL THEN
      v_duration := v_booking.end_datetime::TIMESTAMPTZ - v_booking.start_datetime::TIMESTAMPTZ;
      IF v_duration > INTERVAL '0 second' THEN
        v_new_end := v_new_start + v_duration;
      ELSE
        v_new_end := v_new_start + ((COALESCE(v_booking.duration_days, v_booking.days, 1)) || ' days')::INTERVAL;
      END IF;
    ELSE
      v_new_end := v_new_start + ((COALESCE(v_booking.duration_days, v_booking.days, 1)) || ' days')::INTERVAL;
    END IF;
  END IF;

  v_date_str := to_char(v_new_start AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD');
  v_time_str := to_char(v_new_start AT TIME ZONE 'Asia/Kolkata', 'HH24:MI');

  -- Clear cancellation from fare_summary
  v_updated_fare := COALESCE(v_booking.fare_summary, '{}'::jsonb) - 'cancellation';

  PERFORM set_config('actdrive.in_rpc', 'true', true);

  UPDATE public.bookings
  SET
    start_datetime = p_new_start_datetime,
    end_datetime = to_char(v_new_end, 'YYYY-MM-DD"T"HH24:MI:SSOF'),
    date = v_date_str,
    time = v_time_str,
    status = 'open',
    priority = 'normal',
    is_urgent = false,
    escalation_level = 0,
    reopened_at = v_now,
    driver_id = NULL,
    driver_name = NULL,
    driver_phone = NULL,
    cancelled_by = NULL,
    cancel_reason = NULL,
    cancelled_at = NULL,
    cancelled_by_id = NULL,
    updated_at = v_now,
    fare_summary = v_updated_fare
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'open',
    'date', v_date_str,
    'time', v_time_str,
    'start_datetime', p_new_start_datetime,
    'end_datetime', to_char(v_new_end, 'YYYY-MM-DD"T"HH24:MI:SSOF')
  );
END;
$$;

