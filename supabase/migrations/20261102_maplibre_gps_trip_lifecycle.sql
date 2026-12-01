-- ==============================================================================
-- MapLibre GPS Trip Lifecycle & Driver Tracking Migration
-- Adds GPS verification for: Arrival (150m) -> Start OTP (150m) -> Complete OTP
-- Adds live driver tracking via public.driver_locations
-- ==============================================================================

-- 1. Update status check constraint to include new GPS lifecycle statuses
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_status_check'
  ) THEN
    ALTER TABLE public.bookings DROP CONSTRAINT bookings_status_check;
  END IF;
  
  ALTER TABLE public.bookings
    ADD CONSTRAINT bookings_status_check
    CHECK (status IN (
      'open',
      'booked',
      'driver_arrived',
      'start_pending',
      'started',
      'complete_pending',
      'completed',
      'cancelled',
      'cancel_requested',
      'expired'
    ));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 2. New GPS lifecycle columns on bookings
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS driver_arrived_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS driver_arrived_lat    NUMERIC(9,6),
  ADD COLUMN IF NOT EXISTS driver_arrived_lng    NUMERIC(9,6),
  ADD COLUMN IF NOT EXISTS trip_started_at       TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trip_started_lat      NUMERIC(9,6),
  ADD COLUMN IF NOT EXISTS trip_started_lng      NUMERIC(9,6),
  ADD COLUMN IF NOT EXISTS trip_completed_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trip_completed_lat    NUMERIC(9,6),
  ADD COLUMN IF NOT EXISTS trip_completed_lng    NUMERIC(9,6),
  ADD COLUMN IF NOT EXISTS start_otp_expires_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS start_otp_attempts    SMALLINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS end_otp_expires_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_otp_attempts      SMALLINT DEFAULT 0;

-- 3. Driver live-location tracking table
CREATE TABLE IF NOT EXISTS public.driver_locations (
  driver_id   TEXT        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  booking_id  TEXT        REFERENCES public.bookings(id) ON DELETE SET NULL,
  lat         NUMERIC(9,6) NOT NULL,
  lng         NUMERIC(9,6) NOT NULL,
  accuracy    NUMERIC(6,2),
  heading     NUMERIC(5,2),
  speed       NUMERIC(6,2),
  timestamp   TIMESTAMPTZ  NOT NULL,
  updated_at  TIMESTAMPTZ  DEFAULT now()
);

-- Enable Realtime for driver_locations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'driver_locations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.driver_locations;
  END IF;
END $$;

-- RLS for driver_locations
ALTER TABLE public.driver_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Driver writes own location" ON public.driver_locations;
CREATE POLICY "Driver writes own location" ON public.driver_locations
  FOR ALL USING (driver_id = auth.uid()::text);

DROP POLICY IF EXISTS "Owner reads driver location for active booking" ON public.driver_locations;
CREATE POLICY "Owner reads driver location for active booking" ON public.driver_locations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND b.owner_id = auth.uid()::text
        AND b.status IN ('booked', 'driver_arrived', 'start_pending', 'started', 'complete_pending')
    )
  );

-- 4. RPC: confirm_driver_arrival
-- Validates that the driver is within 150 m of the pickup, then sets status = 'driver_arrived'
CREATE OR REPLACE FUNCTION public.confirm_driver_arrival(
  p_booking_id TEXT,
  p_lat        NUMERIC,
  p_lng        NUMERIC,
  p_accuracy   NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_booking      RECORD;
  v_pickup_lat   NUMERIC;
  v_pickup_lng   NUMERIC;
  v_distance_m   NUMERIC;
  v_radius_m     NUMERIC := 150;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
    AND driver_id = auth.uid()::text
    AND status = 'booked'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Booking not found or not in booked status');
  END IF;

  v_pickup_lat := (v_booking.pickup->>'lat')::numeric;
  v_pickup_lng := (v_booking.pickup->>'lng')::numeric;

  IF v_pickup_lat IS NULL OR v_pickup_lng IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Pickup coordinates not found on booking');
  END IF;

  v_distance_m := public.haversine_distance_km(p_lat, p_lng, v_pickup_lat, v_pickup_lng) * 1000;

  IF v_distance_m > v_radius_m THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', format('You are %.0f meters away. You must be within 150 meters to confirm arrival.', v_distance_m),
      'distanceM', round(v_distance_m)
    );
  END IF;

  UPDATE public.bookings SET
    status             = 'driver_arrived',
    driver_arrived_at  = now(),
    driver_arrived_lat = p_lat,
    driver_arrived_lng = p_lng,
    updated_at         = now()
  WHERE id = p_booking_id;

  RETURN jsonb_build_object('success', true, 'distanceM', round(v_distance_m));
END;
$$;

-- 5. RPC: request_start_otp
-- Validates driver is within 150 m, generates cryptographically secure 6-digit OTP, sets status = 'start_pending'
CREATE OR REPLACE FUNCTION public.request_start_otp(
  p_booking_id TEXT,
  p_lat        NUMERIC,
  p_lng        NUMERIC,
  p_accuracy   NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_booking      RECORD;
  v_pickup_lat   NUMERIC;
  v_pickup_lng   NUMERIC;
  v_distance_m   NUMERIC;
  v_radius_m     NUMERIC := 150;
  v_otp          TEXT;
  v_expires_at   TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
    AND driver_id = auth.uid()::text
    AND status = 'driver_arrived'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Booking not found or driver has not confirmed arrival');
  END IF;

  v_pickup_lat := (v_booking.pickup->>'lat')::numeric;
  v_pickup_lng := (v_booking.pickup->>'lng')::numeric;

  IF v_pickup_lat IS NULL OR v_pickup_lng IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Pickup coordinates not found on booking');
  END IF;

  v_distance_m := public.haversine_distance_km(p_lat, p_lng, v_pickup_lat, v_pickup_lng) * 1000;

  IF v_distance_m > v_radius_m THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', format('You are %.0f meters away. You must be within 150 meters to start the trip.', v_distance_m),
      'distanceM', round(v_distance_m)
    );
  END IF;

  -- Cryptographically secure 6-digit random code
  v_otp := lpad(
    (mod(abs(('x' || encode(gen_random_bytes(3), 'hex'))::bit(24)::int), 900000) + 100000)::text,
    6, '0'
  );
  v_expires_at := now() + interval '10 minutes';

  -- Store OTP in fare_summary (accessed only by owner view, never driver)
  UPDATE public.bookings SET
    status               = 'start_pending',
    start_otp_expires_at = v_expires_at,
    start_otp_attempts   = 0,
    fare_summary         = jsonb_set(
      COALESCE(fare_summary, '{}'::jsonb),
      '{otp}',
      to_jsonb(v_otp)
    ),
    updated_at           = now()
  WHERE id = p_booking_id;

  RETURN jsonb_build_object('success', true, 'expiresAt', v_expires_at);
END;
$$;

-- 6. RPC: verify_start_otp
-- Validates OTP entered by driver, rechecks 150m radius, sets status = 'started'
CREATE OR REPLACE FUNCTION public.verify_start_otp(
  p_booking_id   TEXT,
  p_entered_otp  TEXT,
  p_lat          NUMERIC,
  p_lng          NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_booking      RECORD;
  v_pickup_lat   NUMERIC;
  v_pickup_lng   NUMERIC;
  v_distance_m   NUMERIC;
  v_radius_m     NUMERIC := 150;
  v_stored_otp   TEXT;
  v_max_attempts SMALLINT := 5;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
    AND driver_id = auth.uid()::text
    AND status = 'start_pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Booking not found or not awaiting start verification');
  END IF;

  IF v_booking.start_otp_expires_at IS NOT NULL AND now() > v_booking.start_otp_expires_at THEN
    RETURN jsonb_build_object('success', false, 'error', 'OTP has expired. Please slide again to generate a new OTP.');
  END IF;

  IF COALESCE(v_booking.start_otp_attempts, 0) >= v_max_attempts THEN
    RETURN jsonb_build_object('success', false, 'error', 'Maximum OTP attempts reached.');
  END IF;

  v_pickup_lat := (v_booking.pickup->>'lat')::numeric;
  v_pickup_lng := (v_booking.pickup->>'lng')::numeric;

  IF v_pickup_lat IS NOT NULL AND v_pickup_lng IS NOT NULL THEN
    v_distance_m := public.haversine_distance_km(p_lat, p_lng, v_pickup_lat, v_pickup_lng) * 1000;
    IF v_distance_m > v_radius_m THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', format('You are %.0f meters away from pickup. You must be within 150 meters.', v_distance_m),
        'distanceM', round(v_distance_m)
      );
    END IF;
  END IF;

  v_stored_otp := v_booking.fare_summary->>'otp';

  IF v_stored_otp IS NULL OR v_stored_otp != p_entered_otp THEN
    UPDATE public.bookings SET
      start_otp_attempts = COALESCE(start_otp_attempts, 0) + 1,
      updated_at = now()
    WHERE id = p_booking_id;
    RETURN jsonb_build_object('success', false, 'error', 'Invalid OTP. Please check with customer and try again.');
  END IF;

  -- Success: Start trip
  UPDATE public.bookings SET
    status             = 'started',
    trip_started_at    = now(),
    trip_started_lat   = p_lat,
    trip_started_lng   = p_lng,
    fare_summary       = COALESCE(fare_summary, '{}'::jsonb) - 'otp',
    updated_at         = now()
  WHERE id = p_booking_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 7. RPC: request_complete_otp
-- Validates driver is within 150m of destination (or pickup for round trip), generates completion OTP, sets complete_pending
CREATE OR REPLACE FUNCTION public.request_complete_otp(
  p_booking_id TEXT,
  p_lat        NUMERIC,
  p_lng        NUMERIC,
  p_accuracy   NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_booking      RECORD;
  v_dest_lat     NUMERIC;
  v_dest_lng     NUMERIC;
  v_distance_m   NUMERIC;
  v_radius_m     NUMERIC := 150;
  v_otp          TEXT;
  v_expires_at   TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
    AND driver_id = auth.uid()::text
    AND status = 'started'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Booking not found or trip is not in progress');
  END IF;

  -- For round trips or when drop_location is null, destination is pickup location
  IF v_booking.drop_location IS NOT NULL AND v_booking.drop_location->>'lat' IS NOT NULL THEN
    v_dest_lat := (v_booking.drop_location->>'lat')::numeric;
    v_dest_lng := (v_booking.drop_location->>'lng')::numeric;
  ELSE
    v_dest_lat := (v_booking.pickup->>'lat')::numeric;
    v_dest_lng := (v_booking.pickup->>'lng')::numeric;
  END IF;

  IF v_dest_lat IS NOT NULL AND v_dest_lng IS NOT NULL THEN
    v_distance_m := public.haversine_distance_km(p_lat, p_lng, v_dest_lat, v_dest_lng) * 1000;
    IF v_distance_m > v_radius_m THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', format('You are %.0f meters away from destination. You must be within 150 meters to complete the trip.', v_distance_m),
        'distanceM', round(v_distance_m)
      );
    END IF;
  END IF;

  -- Generate 6-digit cryptographic OTP
  v_otp := lpad(
    (mod(abs(('x' || encode(gen_random_bytes(3), 'hex'))::bit(24)::int), 900000) + 100000)::text,
    6, '0'
  );
  v_expires_at := now() + interval '10 minutes';

  UPDATE public.bookings SET
    status             = 'complete_pending',
    end_otp_expires_at = v_expires_at,
    end_otp_attempts   = 0,
    fare_summary       = jsonb_set(
      COALESCE(fare_summary, '{}'::jsonb),
      '{end_otp}',
      to_jsonb(v_otp)
    ),
    updated_at         = now()
  WHERE id = p_booking_id;

  RETURN jsonb_build_object('success', true, 'expiresAt', v_expires_at);
END;
$$;

-- 8. RPC: verify_complete_otp
CREATE OR REPLACE FUNCTION public.verify_complete_otp(
  p_booking_id   TEXT,
  p_entered_otp  TEXT,
  p_lat          NUMERIC,
  p_lng          NUMERIC,
  p_settlement   JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_booking      RECORD;
  v_stored_otp   TEXT;
  v_max_attempts SMALLINT := 5;
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
    AND driver_id = auth.uid()::text
    AND status = 'complete_pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Booking not found or not awaiting completion verification');
  END IF;

  IF v_booking.end_otp_expires_at IS NOT NULL AND now() > v_booking.end_otp_expires_at THEN
    RETURN jsonb_build_object('success', false, 'error', 'OTP has expired. Please slide again to generate a new OTP.');
  END IF;

  IF COALESCE(v_booking.end_otp_attempts, 0) >= v_max_attempts THEN
    RETURN jsonb_build_object('success', false, 'error', 'Maximum OTP attempts reached.');
  END IF;

  v_stored_otp := v_booking.fare_summary->>'end_otp';

  IF v_stored_otp IS NULL OR v_stored_otp != p_entered_otp THEN
    UPDATE public.bookings SET
      end_otp_attempts = COALESCE(end_otp_attempts, 0) + 1,
      updated_at = now()
    WHERE id = p_booking_id;
    RETURN jsonb_build_object('success', false, 'error', 'Invalid OTP. Please check with customer and try again.');
  END IF;

  -- Complete trip
  UPDATE public.bookings SET
    status             = 'completed',
    trip_completed_at  = now(),
    trip_completed_lat = p_lat,
    trip_completed_lng = p_lng,
    fare_summary       = COALESCE(fare_summary, '{}'::jsonb) - 'end_otp',
    updated_at         = now()
  WHERE id = p_booking_id;

  -- Stop live tracking by removing driver's entry from active driver_locations
  DELETE FROM public.driver_locations WHERE booking_id = p_booking_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 9. RPC: upsert_driver_location
CREATE OR REPLACE FUNCTION public.upsert_driver_location(
  p_booking_id TEXT,
  p_lat        NUMERIC,
  p_lng        NUMERIC,
  p_accuracy   NUMERIC DEFAULT NULL,
  p_heading    NUMERIC DEFAULT NULL,
  p_speed      NUMERIC DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.driver_locations (
    driver_id,
    booking_id,
    lat,
    lng,
    accuracy,
    heading,
    speed,
    timestamp,
    updated_at
  )
  VALUES (
    auth.uid()::text,
    p_booking_id,
    p_lat,
    p_lng,
    p_accuracy,
    p_heading,
    p_speed,
    now(),
    now()
  )
  ON CONFLICT (driver_id) DO UPDATE SET
    booking_id = p_booking_id,
    lat        = p_lat,
    lng        = p_lng,
    accuracy   = p_accuracy,
    heading    = p_heading,
    speed      = p_speed,
    timestamp  = now(),
    updated_at = now();
END;
$$;

-- 10. Grants
GRANT EXECUTE ON FUNCTION public.confirm_driver_arrival TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_start_otp TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_start_otp TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_complete_otp TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_complete_otp TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_driver_location TO authenticated;

