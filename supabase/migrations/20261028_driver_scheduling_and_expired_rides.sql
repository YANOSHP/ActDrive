-- Migration: Driver Scheduling Conflict Prevention, Expired Ride Hiding, and Additional Demo Accounts

-- 1. Enhanced accept_booking RPC with Expiration and Overlap Scheduling Validation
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
  v_target_start TIMESTAMPTZ;
  v_target_end TIMESTAMPTZ;
  v_conflict RECORD;
BEGIN
  -- 1. Lock the booking row to prevent race conditions
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  -- 2. Verify booking is open
  IF v_booking.status != 'open' THEN
    RAISE EXCEPTION 'Booking #% is no longer open (current status: %)', p_booking_id, v_booking.status;
  END IF;

  -- 3. Check if pickup time has already passed (expired)
  BEGIN
    v_pickup_time := COALESCE(
      v_booking.start_datetime,
      (v_booking.date || ' ' || COALESCE(v_booking.time, '00:00'))::TIMESTAMPTZ
    );
  EXCEPTION WHEN OTHERS THEN
    v_pickup_time := v_now;
  END;

  IF v_pickup_time <= v_now THEN
    RAISE EXCEPTION 'This ride has already expired as the scheduled pickup time has passed.';
  END IF;

  -- 4. Verify driver is not excluded
  IF v_booking.excluded_driver_ids IS NOT NULL AND v_caller = ANY(v_booking.excluded_driver_ids) THEN
    RAISE EXCEPTION 'You cannot accept this trip because you previously cancelled it.';
  END IF;

  -- 5. Calculate target booking interval [Start, End]
  v_target_start := v_pickup_time;
  IF v_booking.end_datetime IS NOT NULL AND v_booking.end_datetime > v_target_start THEN
    v_target_end := v_booking.end_datetime;
  ELSIF v_booking.duration_days IS NOT NULL AND v_booking.duration_days > 0 THEN
    v_target_end := v_target_start + (v_booking.duration_days || ' days')::INTERVAL;
  ELSIF v_booking.days IS NOT NULL AND v_booking.days > 0 THEN
    v_target_end := v_target_start + (v_booking.days || ' days')::INTERVAL;
  ELSIF v_booking.duration_hours IS NOT NULL AND v_booking.duration_hours > 0 THEN
    v_target_end := v_target_start + (v_booking.duration_hours || ' hours')::INTERVAL;
  ELSE
    v_target_end := v_target_start + interval '4 hours';
  END IF;

  -- 6. Check for scheduling conflicts with any active accepted ride for this driver
  SELECT id, date, time, start_datetime, end_datetime INTO v_conflict
  FROM public.bookings
  WHERE driver_id = p_driver_id
    AND status IN ('booked', 'started', 'confirmed')
    AND id != p_booking_id
    AND (
      -- StartA < EndB AND StartB < EndA
      COALESCE(start_datetime, (date || ' ' || COALESCE(time, '00:00'))::TIMESTAMPTZ) < v_target_end
      AND
      COALESCE(
        end_datetime,
        COALESCE(start_datetime, (date || ' ' || COALESCE(time, '00:00'))::TIMESTAMPTZ) +
        (COALESCE(duration_days, days, 1) || ' days')::INTERVAL
      ) > v_target_start
    )
  LIMIT 1;

  IF v_conflict.id IS NOT NULL THEN
    RAISE EXCEPTION 'You already have a ride scheduled during this time. Please choose another ride.';
  END IF;

  -- 7. Assign driver and set status to 'booked'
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
    'status', 'booked',
    'driver_id', p_driver_id
  );
END;
$$;

-- 2. Function to fetch available non-expired open bookings for drivers
CREATE OR REPLACE FUNCTION public.get_available_driver_bookings(
  p_city TEXT DEFAULT NULL,
  p_driver_id TEXT DEFAULT NULL
)
RETURNS SETOF public.bookings
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT *
  FROM public.bookings
  WHERE status = 'open'
    AND COALESCE(start_datetime, (date || ' ' || COALESCE(time, '00:00'))::TIMESTAMPTZ) > timezone('utc'::TEXT, now())
    AND (p_city IS NULL OR p_city = 'all' OR lower(city) = lower(p_city))
    AND (p_driver_id IS NULL OR excluded_driver_ids IS NULL OR NOT (p_driver_id = ANY(excluded_driver_ids)))
  ORDER BY
    CASE
      WHEN is_urgent IS TRUE OR priority = 'urgent' THEN 1
      WHEN priority = 'high' THEN 2
      ELSE 3
    END ASC,
    COALESCE(start_datetime, (date || ' ' || COALESCE(time, '00:00'))::TIMESTAMPTZ) ASC;
$$;

-- 3. Additional Demo Owner and Demo Driver Accounts
INSERT INTO public.users (id, name, phone, email, role, roles, city, state)
VALUES
  ('demo-owner-2-uid', 'Priya Sundaram', '+919876543213', 'owner2@actdrive.com', 'owner', ARRAY['owner'], 'Coimbatore', 'Tamil Nadu'),
  ('demo-driver-2-uid', 'Karthik Raja', '+919876543214', 'driver2@actdrive.com', 'driver', ARRAY['driver'], 'Coimbatore', 'Tamil Nadu')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  phone = EXCLUDED.phone,
  email = EXCLUDED.email,
  city = EXCLUDED.city,
  state = EXCLUDED.state;

INSERT INTO public.drivers (id, user_id, status, approved, online, rating, total_rides, licence_number)
VALUES
  ('demo-driver-2-uid', 'demo-driver-2-uid', 'approved', true, true, 4.95, 14, 'TN3820230098765')
ON CONFLICT (id) DO UPDATE SET
  status = EXCLUDED.status,
  approved = EXCLUDED.approved,
  online = EXCLUDED.online,
  rating = EXCLUDED.rating;

