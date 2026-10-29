-- Migration: High-Priority Ride Logic (5-Hour Rule)
-- Rules enforced:
-- 1. Normal Priority by Default: newly created ride has priority 'normal' if scheduled pickup > 5 hours away.
-- 2. Booking Within 5 Hours: if scheduled pickup <= 5 hours away upon creation, automatically marked 'high'.
-- 3. Unaccepted Ride Escalation: if ride remains unaccepted ('open'), automatically changes from 'normal' to 'high' when remaining time reaches <= 5 hours.
-- 4. Accepted Rides: do NOT automatically escalate if ride is already accepted (status != 'open').
-- 5. RPC & Background sync for batch escalation.

-- 1. Helper function to compute priority based on status, pickup time, and current flags
CREATE OR REPLACE FUNCTION public.calculate_booking_priority(
  p_status TEXT,
  p_date TEXT,
  p_time TEXT,
  p_start_datetime TIMESTAMPTZ,
  p_current_priority TEXT,
  p_is_urgent BOOLEAN
)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
  v_pickup TIMESTAMPTZ;
  v_hours_left NUMERIC;
BEGIN
  -- 1. Explicit urgent rides always stay urgent
  IF p_is_urgent IS TRUE OR p_current_priority = 'urgent' THEN
    RETURN 'urgent';
  END IF;

  -- 2. Accepted/booked/started/completed/cancelled rides do NOT automatically escalate
  IF p_status IS NOT NULL AND p_status != 'open' THEN
    RETURN COALESCE(p_current_priority, 'normal');
  END IF;

  -- 3. For open rides, determine scheduled pickup timestamp
  IF p_start_datetime IS NOT NULL THEN
    v_pickup := p_start_datetime;
  ELSE
    BEGIN
      v_pickup := (p_date || ' ' || COALESCE(p_time, '00:00'))::TIMESTAMPTZ;
    EXCEPTION WHEN OTHERS THEN
      -- If string parsing fails, retain current priority
      RETURN COALESCE(p_current_priority, 'normal');
    END;
  END IF;

  -- Calculate hours remaining until pickup
  v_hours_left := EXTRACT(EPOCH FROM (v_pickup - v_now)) / 3600.0;

  -- 4. 5-Hour Rule for unaccepted rides:
  -- <= 5 hours: High Priority
  -- > 5 hours: Normal Priority
  IF v_hours_left <= 5.0 THEN
    RETURN 'high';
  ELSE
    RETURN 'normal';
  END IF;
END;
$$;

-- 2. Trigger function to automatically evaluate and set priority on INSERT or UPDATE
CREATE OR REPLACE FUNCTION public.trg_booking_auto_priority()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Evaluate priority using the standardized 5-hour rule
  NEW.priority := public.calculate_booking_priority(
    NEW.status,
    NEW.date,
    NEW.time,
    NEW.start_datetime,
    NEW.priority,
    NEW.is_urgent
  );

  RETURN NEW;
END;
$$;

-- Apply trigger before INSERT or UPDATE of relevant columns
DROP TRIGGER IF EXISTS trg_booking_auto_priority ON public.bookings;
CREATE TRIGGER trg_booking_auto_priority
  BEFORE INSERT OR UPDATE OF status, date, time, start_datetime, is_urgent, priority
  ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_booking_auto_priority();

-- 3. RPC to batch escalate all unaccepted open rides whose pickup is <= 5 hours away
CREATE OR REPLACE FUNCTION public.escalate_unaccepted_bookings_priority()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_threshold TIMESTAMPTZ := timezone('utc'::TEXT, now()) + interval '5 hours';
BEGIN
  UPDATE public.bookings
  SET priority = 'high',
      updated_at = timezone('utc'::TEXT, now())
  WHERE status = 'open'
    AND COALESCE(priority, 'normal') = 'normal'
    AND COALESCE(is_urgent, FALSE) = FALSE
    AND (
      (start_datetime IS NOT NULL AND start_datetime <= v_threshold)
      OR (
        start_datetime IS NULL
        AND date IS NOT NULL
        AND (date || ' ' || COALESCE(time, '00:00'))::TIMESTAMPTZ <= v_threshold
      )
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- 4. Single booking priority escalation RPC (callable by client when timer hits threshold)
CREATE OR REPLACE FUNCTION public.escalate_booking_priority(p_booking_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking RECORD;
  v_new_priority TEXT;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  -- Only open rides escalate
  IF v_booking.status != 'open' THEN
    RETURN FALSE;
  END IF;

  v_new_priority := public.calculate_booking_priority(
    v_booking.status,
    v_booking.date,
    v_booking.time,
    v_booking.start_datetime,
    v_booking.priority,
    v_booking.is_urgent
  );

  IF v_new_priority != COALESCE(v_booking.priority, 'normal') THEN
    UPDATE public.bookings
    SET priority = v_new_priority,
        updated_at = timezone('utc'::TEXT, now())
    WHERE id = p_booking_id;
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

