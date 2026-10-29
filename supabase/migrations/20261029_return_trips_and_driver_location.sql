-- ==============================================================================
-- Migration: Driver Location Selection, Default City Feed, Return Trip Matching & Scheduling Conflict Prevention
-- File: supabase/migrations/20261029_return_trips_and_driver_location.sql
-- ==============================================================================

-- 1. Cities Table (Canonical city list for Tamil Nadu and nearby hubs)
CREATE TABLE IF NOT EXISTS public.cities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Tamil Nadu',
  lat NUMERIC(9,6) NOT NULL,
  lng NUMERIC(9,6) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Seed major Tamil Nadu cities with verified coordinates
INSERT INTO public.cities (id, name, state, lat, lng, active) VALUES
  ('coimbatore', 'Coimbatore', 'Tamil Nadu', 11.016844, 76.955833, true),
  ('chennai', 'Chennai', 'Tamil Nadu', 13.082680, 80.270721, true),
  ('salem', 'Salem', 'Tamil Nadu', 11.664325, 78.146011, true),
  ('ooty', 'Ooty', 'Tamil Nadu', 11.410204, 76.695038, true),
  ('tiruppur', 'Tiruppur', 'Tamil Nadu', 11.108524, 77.341064, true),
  ('erode', 'Erode', 'Tamil Nadu', 11.341036, 77.717163, true),
  ('madurai', 'Madurai', 'Tamil Nadu', 9.925201, 78.119774, true),
  ('trichy', 'Tiruchirappalli', 'Tamil Nadu', 10.790483, 78.704674, true),
  ('dindigul', 'Dindigul', 'Tamil Nadu', 10.367312, 77.980293, true),
  ('karur', 'Karur', 'Tamil Nadu', 10.960100, 78.076600, true),
  ('namakkal', 'Namakkal', 'Tamil Nadu', 11.218900, 78.167400, true),
  ('pollachi', 'Pollachi', 'Tamil Nadu', 10.660900, 77.004800, true),
  ('mettupalayam', 'Mettupalayam', 'Tamil Nadu', 11.300000, 76.950000, true),
  ('hosur', 'Hosur', 'Tamil Nadu', 12.740900, 77.825300, true),
  ('vellore', 'Vellore', 'Tamil Nadu', 12.916500, 79.132500, true),
  ('tirunelveli', 'Tirunelveli', 'Tamil Nadu', 8.713900, 77.756700, true),
  ('thanjavur', 'Thanjavur', 'Tamil Nadu', 10.787000, 79.137800, true),
  ('kanyakumari', 'Kanyakumari', 'Tamil Nadu', 8.088300, 77.538500, true),
  ('kodaikanal', 'Kodaikanal', 'Tamil Nadu', 10.238100, 77.489200, true),
  ('pondicherry', 'Puducherry', 'Tamil Nadu', 11.941600, 79.808300, true)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  state = EXCLUDED.state,
  lat = EXCLUDED.lat,
  lng = EXCLUDED.lng,
  active = EXCLUDED.active;

-- 2. Normalize existing users & drivers cities before adding constraints
UPDATE public.users
SET city = CASE
  WHEN lower(trim(city)) IN ('coimbatore', 'cbe') THEN 'coimbatore'
  WHEN lower(trim(city)) IN ('chennai', 'madras') THEN 'chennai'
  WHEN lower(trim(city)) = 'salem' THEN 'salem'
  WHEN lower(trim(city)) IN ('ooty', 'udhagamandalam') THEN 'ooty'
  WHEN lower(trim(city)) = 'tiruppur' THEN 'tiruppur'
  WHEN lower(trim(city)) = 'erode' THEN 'erode'
  WHEN lower(trim(city)) = 'madurai' THEN 'madurai'
  WHEN lower(trim(city)) IN ('trichy', 'tiruchirappalli') THEN 'trichy'
  ELSE 'coimbatore'
END
WHERE city IS NOT NULL AND city != '';

UPDATE public.users SET city = 'coimbatore' WHERE city IS NULL OR city = '';

-- Add driver & user columns
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS also_serves_cities TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS current_city TEXT,
  ADD COLUMN IF NOT EXISTS current_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS home_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS sms_opt_in BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS sandbox_joined BOOLEAN DEFAULT false;

ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS also_serves_cities TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS current_city TEXT,
  ADD COLUMN IF NOT EXISTS current_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS home_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS sms_opt_in BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS sandbox_joined BOOLEAN DEFAULT false;

-- Sync drivers.city from users.city if empty
UPDATE public.drivers d
SET city = u.city
FROM public.users u
WHERE (d.user_id = u.id OR d.id = u.id) AND (d.city IS NULL OR d.city = '');

-- 3. Normalize existing bookings and add drop_city & estimated_end_datetime
UPDATE public.bookings
SET city = CASE
  WHEN lower(trim(city)) IN ('coimbatore', 'cbe') THEN 'coimbatore'
  WHEN lower(trim(city)) IN ('chennai', 'madras') THEN 'chennai'
  WHEN lower(trim(city)) = 'salem' THEN 'salem'
  WHEN lower(trim(city)) IN ('ooty', 'udhagamandalam') THEN 'ooty'
  WHEN lower(trim(city)) = 'tiruppur' THEN 'tiruppur'
  WHEN lower(trim(city)) = 'erode' THEN 'erode'
  WHEN lower(trim(city)) = 'madurai' THEN 'madurai'
  WHEN lower(trim(city)) IN ('trichy', 'tiruchirappalli') THEN 'trichy'
  ELSE 'coimbatore'
END
WHERE city IS NOT NULL;

UPDATE public.bookings SET city = 'coimbatore' WHERE city IS NULL OR city = '';

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS drop_city TEXT,
  ADD COLUMN IF NOT EXISTS estimated_end_datetime TIMESTAMPTZ;

-- Backfill drop_city on existing bookings
UPDATE public.bookings
SET drop_city = CASE
  WHEN drop_city IS NOT NULL AND lower(trim(drop_city)) IN (SELECT id FROM public.cities) THEN lower(trim(drop_city))
  ELSE city
END;

UPDATE public.bookings SET drop_city = 'coimbatore' WHERE drop_city IS NULL OR drop_city = '';

-- Backfill estimated_end_datetime
UPDATE public.bookings
SET estimated_end_datetime = COALESCE(
  NULLIF(end_datetime, '')::TIMESTAMPTZ,
  public.parse_booking_pickup_time(start_datetime, date, time) + interval '4 hours',
  created_at + interval '4 hours'
)
WHERE estimated_end_datetime IS NULL;

-- Add foreign key constraints to cities(id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'fk_bookings_city' AND table_name = 'bookings'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT fk_bookings_city FOREIGN KEY (city) REFERENCES public.cities(id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'fk_bookings_drop_city' AND table_name = 'bookings'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT fk_bookings_drop_city FOREIGN KEY (drop_city) REFERENCES public.cities(id);
  END IF;
END $$;

-- 4. Driver City Changes Table (Home city change audit log, once every 30 days)
CREATE TABLE IF NOT EXISTS public.driver_city_changes (
  id BIGSERIAL PRIMARY KEY,
  driver_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  old_city TEXT REFERENCES public.cities(id),
  new_city TEXT NOT NULL REFERENCES public.cities(id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  changed_by TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_driver_city_changes_driver_date
  ON public.driver_city_changes (driver_id, changed_at DESC);

-- 5. City Pair Durations Table (Seeded with main TN routes)
CREATE TABLE IF NOT EXISTS public.city_pair_durations (
  from_city TEXT NOT NULL REFERENCES public.cities(id),
  to_city TEXT NOT NULL REFERENCES public.cities(id),
  minutes INTEGER NOT NULL,
  km NUMERIC(6,1) NOT NULL,
  PRIMARY KEY (from_city, to_city)
);

INSERT INTO public.city_pair_durations (from_city, to_city, minutes, km) VALUES
  -- Coimbatore corridors
  ('coimbatore', 'salem', 180, 165.0),
  ('salem', 'coimbatore', 180, 165.0),
  ('coimbatore', 'ooty', 180, 85.0),
  ('ooty', 'coimbatore', 180, 85.0),
  ('coimbatore', 'tiruppur', 65, 55.0),
  ('tiruppur', 'coimbatore', 65, 55.0),
  ('coimbatore', 'erode', 110, 100.0),
  ('erode', 'coimbatore', 110, 100.0),
  ('coimbatore', 'madurai', 240, 215.0),
  ('madurai', 'coimbatore', 240, 215.0),
  ('coimbatore', 'chennai', 540, 510.0),
  ('chennai', 'coimbatore', 540, 510.0),
  ('coimbatore', 'pollachi', 55, 45.0),
  ('pollachi', 'coimbatore', 55, 45.0),
  ('coimbatore', 'mettupalayam', 45, 35.0),
  ('mettupalayam', 'coimbatore', 45, 35.0),
  ('coimbatore', 'trichy', 240, 220.0),
  ('trichy', 'coimbatore', 240, 220.0),
  ('coimbatore', 'dindigul', 190, 170.0),
  ('dindigul', 'coimbatore', 190, 170.0),

  -- Salem corridors
  ('salem', 'chennai', 360, 345.0),
  ('chennai', 'salem', 360, 345.0),
  ('salem', 'erode', 75, 65.0),
  ('erode', 'salem', 75, 65.0),
  ('salem', 'hosur', 170, 160.0),
  ('hosur', 'salem', 170, 160.0),
  ('salem', 'trichy', 160, 140.0),
  ('trichy', 'salem', 160, 140.0),
  ('salem', 'namakkal', 55, 50.0),
  ('namakkal', 'salem', 55, 50.0),

  -- Erode / Tiruppur corridors
  ('tiruppur', 'erode', 55, 50.0),
  ('erode', 'tiruppur', 55, 50.0),
  ('erode', 'karur', 80, 65.0),
  ('karur', 'erode', 80, 65.0),

  -- Madurai / South corridors
  ('madurai', 'chennai', 480, 460.0),
  ('chennai', 'madurai', 480, 460.0),
  ('madurai', 'trichy', 130, 135.0),
  ('trichy', 'madurai', 130, 135.0),
  ('madurai', 'dindigul', 65, 60.0),
  ('dindigul', 'madurai', 65, 60.0),
  ('madurai', 'tirunelveli', 160, 160.0),
  ('tirunelveli', 'madurai', 160, 160.0),
  ('madurai', 'kanyakumari', 240, 245.0),
  ('kanyakumari', 'madurai', 240, 245.0),

  -- Trichy corridors
  ('trichy', 'chennai', 340, 330.0),
  ('chennai', 'trichy', 340, 330.0),
  ('trichy', 'thanjavur', 55, 55.0),
  ('thanjavur', 'trichy', 55, 55.0),
  ('trichy', 'karur', 90, 80.0),
  ('karur', 'trichy', 90, 80.0),

  -- Ooty / Nilgiris
  ('ooty', 'mettupalayam', 120, 50.0),
  ('mettupalayam', 'ooty', 120, 50.0)
ON CONFLICT (from_city, to_city) DO UPDATE SET
  minutes = EXCLUDED.minutes,
  km = EXCLUDED.km;

-- 6. Haversine Distance & Route Travel Time Calculations
CREATE OR REPLACE FUNCTION public.haversine_distance_km(
  lat1 NUMERIC, lon1 NUMERIC,
  lat2 NUMERIC, lon2 NUMERIC
)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  r NUMERIC := 6371.0;
  dlat NUMERIC;
  dlon NUMERIC;
  a NUMERIC;
  c NUMERIC;
BEGIN
  IF lat1 IS NULL OR lon1 IS NULL OR lat2 IS NULL OR lon2 IS NULL THEN
    RETURN 0;
  END IF;
  dlat := radians(lat2 - lat1);
  dlon := radians(lon2 - lon1);
  a := sin(dlat/2)^2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon/2)^2;
  c := 2 * atan2(sqrt(a), sqrt(1 - a));
  RETURN r * c;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_travel_time(
  p_from_city TEXT,
  p_to_city TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_from TEXT := lower(trim(COALESCE(p_from_city, '')));
  v_to TEXT := lower(trim(COALESCE(p_to_city, '')));
  v_minutes INTEGER;
  v_c1 RECORD;
  v_c2 RECORD;
  v_dist_km NUMERIC;
BEGIN
  -- Same-city travel time = 20 minutes
  IF v_from = '' OR v_to = '' OR v_from = v_to THEN
    RETURN 20;
  END IF;

  -- 1. Direct or reverse lookup from seeded corridors
  SELECT minutes INTO v_minutes
  FROM public.city_pair_durations
  WHERE (from_city = v_from AND to_city = v_to)
     OR (from_city = v_to AND to_city = v_from)
  LIMIT 1;

  IF v_minutes IS NOT NULL THEN
    RETURN v_minutes;
  END IF;

  -- 2. Fallback formula: haversine * 1.3 / 45 km/h in minutes (without 30-min stop allowance)
  SELECT lat, lng INTO v_c1 FROM public.cities WHERE id = v_from;
  SELECT lat, lng INTO v_c2 FROM public.cities WHERE id = v_to;

  IF v_c1.lat IS NOT NULL AND v_c2.lat IS NOT NULL THEN
    v_dist_km := public.haversine_distance_km(v_c1.lat, v_c1.lng, v_c2.lat, v_c2.lng);
    v_minutes := round((v_dist_km * 1.3 / 45.0) * 60);
    RETURN GREATEST(v_minutes, 20);
  END IF;

  RETURN 60;
END;
$$;

-- 7. SQL Function: driver_can_take(driver_id, booking_id) returning (ok boolean, reason text)
CREATE OR REPLACE FUNCTION public.driver_can_take(
  p_driver_id TEXT,
  p_booking_id TEXT
)
RETURNS TABLE(ok BOOLEAN, reason TEXT)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_new RECORD;
  v_new_start TIMESTAMPTZ;
  v_new_end TIMESTAMPTZ;
  v_new_pickup_city TEXT;
  v_new_drop_city TEXT;
  v_existing RECORD;
  v_exist_start TIMESTAMPTZ;
  v_exist_end TIMESTAMPTZ;
  v_exist_pickup_city TEXT;
  v_exist_drop_city TEXT;
  v_buffer INTERVAL := interval '30 minutes';
  v_travel_after_min INTEGER;
  v_travel_before_min INTEGER;
BEGIN
  -- 1. Fetch new target booking
  SELECT * INTO v_new
  FROM public.bookings
  WHERE id = p_booking_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'Booking not found';
    RETURN;
  END IF;

  -- Excluded drivers check
  IF v_new.excluded_driver_ids IS NOT NULL AND p_driver_id = ANY(v_new.excluded_driver_ids) THEN
    RETURN QUERY SELECT false, 'You cannot take this ride because you previously cancelled it';
    RETURN;
  END IF;

  -- Compute new start
  v_new_start := public.parse_booking_pickup_time(v_new.start_datetime, v_new.date, v_new.time);
  IF v_new_start IS NULL THEN
    v_new_start := timezone('utc'::text, now());
  END IF;

  -- Compute new end (fallback never treats null as no conflict)
  IF v_new.estimated_end_datetime IS NOT NULL THEN
    v_new_end := v_new.estimated_end_datetime;
  ELSIF v_new.end_datetime IS NOT NULL AND v_new.end_datetime != '' THEN
    BEGIN
      v_new_end := v_new.end_datetime::TIMESTAMPTZ;
    EXCEPTION WHEN OTHERS THEN
      v_new_end := v_new_start + interval '4 hours';
    END;
  ELSE
    v_new_end := v_new_start + interval '4 hours';
  END IF;

  IF v_new_end <= v_new_start THEN
    v_new_end := v_new_start + interval '2 hours';
  END IF;

  v_new_pickup_city := lower(trim(COALESCE(v_new.city, 'coimbatore')));
  v_new_drop_city := lower(trim(COALESCE(v_new.drop_city, v_new_pickup_city)));

  -- 2. Inspect active bookings of driver
  FOR v_existing IN
    SELECT *
    FROM public.bookings
    WHERE driver_id = p_driver_id
      AND status IN ('booked', 'started')
      AND id != p_booking_id
  LOOP
    v_exist_start := public.parse_booking_pickup_time(v_existing.start_datetime, v_existing.date, v_existing.time);
    IF v_exist_start IS NULL THEN
      v_exist_start := timezone('utc'::text, now());
    END IF;

    IF v_existing.estimated_end_datetime IS NOT NULL THEN
      v_exist_end := v_existing.estimated_end_datetime;
    ELSIF v_existing.end_datetime IS NOT NULL AND v_existing.end_datetime != '' THEN
      BEGIN
        v_exist_end := v_existing.end_datetime::TIMESTAMPTZ;
      EXCEPTION WHEN OTHERS THEN
        v_exist_end := v_exist_start + interval '4 hours';
      END;
    ELSE
      v_exist_end := v_exist_start + interval '4 hours';
    END IF;

    IF v_exist_end <= v_exist_start THEN
      v_exist_end := v_exist_start + interval '2 hours';
    END IF;

    v_exist_pickup_city := lower(trim(COALESCE(v_existing.city, 'coimbatore')));
    v_exist_drop_city := lower(trim(COALESCE(v_existing.drop_city, v_exist_pickup_city)));

    -- Condition 1: New ride starts AFTER existing ride ends + buffer + travel_time(existing.drop -> new.pickup)
    v_travel_after_min := public.get_travel_time(v_exist_drop_city, v_new_pickup_city);

    -- Condition 2: New ride ends BEFORE existing ride starts - buffer - travel_time(new.drop -> existing.pickup)
    v_travel_before_min := public.get_travel_time(v_new_drop_city, v_exist_pickup_city);

    IF NOT (
      (v_new_start >= v_exist_end + v_buffer + (v_travel_after_min || ' minutes')::interval)
      OR
      (v_new_end + v_buffer + (v_travel_before_min || ' minutes')::interval <= v_exist_start)
    ) THEN
      RETURN QUERY SELECT false,
        'Overlaps your ' || COALESCE(v_existing.pickup_area, v_exist_pickup_city) ||
        ' to ' || COALESCE(v_existing.dropoff_area, v_exist_drop_city) || ' trip (Trip #' || v_existing.id || ')';
      RETURN;
    END IF;
  END LOOP;

  RETURN QUERY SELECT true, 'Available';
END;
$$;

-- 8. Enhanced accept_booking RPC with pg_advisory_xact_lock and driver_can_take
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
  v_can_take RECORD;
BEGIN
  -- 1. Advisory transaction lock to prevent race conditions per driver
  PERFORM pg_advisory_xact_lock(hashtext(p_driver_id));

  -- 2. Lock the booking row to prevent concurrent assignment
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  -- 3. Verify booking is open
  IF v_booking.status != 'open' THEN
    RAISE EXCEPTION 'Booking #% is no longer open (current status: %)', p_booking_id, v_booking.status;
  END IF;

  -- 4. Check if pickup time has already passed (expired)
  v_pickup_time := public.parse_booking_pickup_time(v_booking.start_datetime, v_booking.date, v_booking.time);
  IF v_pickup_time IS NOT NULL AND v_pickup_time <= v_now THEN
    RAISE EXCEPTION 'This ride has already expired as the scheduled pickup time has passed.';
  END IF;

  -- 5. Verify driver is not excluded
  IF v_booking.excluded_driver_ids IS NOT NULL AND v_caller = ANY(v_booking.excluded_driver_ids) THEN
    RAISE EXCEPTION 'You cannot accept this trip because you previously cancelled it.';
  END IF;

  -- 6. Check scheduling conflict using driver_can_take
  SELECT ok, reason INTO v_can_take
  FROM public.driver_can_take(p_driver_id, p_booking_id);

  IF NOT v_can_take.ok THEN
    RAISE EXCEPTION 'Scheduling conflict: %', v_can_take.reason;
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

  -- 8. Add real-time notifications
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
    'Driver Assigned! 🚗',
    p_driver_name || ' has accepted your booking #' || p_booking_id || '.',
    'driver_accepted',
    p_booking_id,
    jsonb_build_object(
      'bookingId', p_booking_id,
      'driverId', p_driver_id,
      'driverName', p_driver_name,
      'driverPhone', p_driver_phone
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'booked',
    'driver_id', p_driver_id
  );
END;
$$;

-- 9. Home City Change Function (Enforces 1 change per 30 days unless admin override)
CREATE OR REPLACE FUNCTION public.change_driver_home_city(
  p_driver_id TEXT,
  p_new_city TEXT,
  p_is_admin BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_driver RECORD;
  v_last_change TIMESTAMPTZ;
  v_old_city TEXT;
  v_new_city_clean TEXT := lower(trim(p_new_city));
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.cities WHERE id = v_new_city_clean AND active = true) THEN
    RAISE EXCEPTION 'Invalid city selected: %', p_new_city;
  END IF;

  SELECT * INTO v_driver
  FROM public.users
  WHERE id = p_driver_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User % not found', p_driver_id;
  END IF;

  v_old_city := v_driver.city;

  IF v_old_city = v_new_city_clean THEN
    RETURN jsonb_build_object('success', true, 'city', v_new_city_clean, 'message', 'City unchanged');
  END IF;

  IF NOT p_is_admin THEN
    SELECT changed_at INTO v_last_change
    FROM public.driver_city_changes
    WHERE driver_id = p_driver_id
    ORDER BY changed_at DESC
    LIMIT 1;

    IF v_last_change IS NOT NULL AND v_last_change > v_now - interval '30 days' THEN
      RAISE EXCEPTION 'Home city can only be changed once every 30 days. Last changed on %', to_char(v_last_change AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD');
    END IF;
  END IF;

  UPDATE public.users
  SET city = v_new_city_clean,
      home_city_updated_at = v_now
  WHERE id = p_driver_id;

  UPDATE public.drivers
  SET city = v_new_city_clean,
      home_city_updated_at = v_now
  WHERE user_id = p_driver_id OR id = p_driver_id;

  INSERT INTO public.driver_city_changes (driver_id, old_city, new_city, changed_at, changed_by)
  VALUES (p_driver_id, v_old_city, v_new_city_clean, v_now, CASE WHEN p_is_admin THEN 'admin' ELSE p_driver_id END);

  RETURN jsonb_build_object(
    'success', true,
    'driver_id', p_driver_id,
    'old_city', v_old_city,
    'new_city', v_new_city_clean,
    'changed_at', v_now
  );
END;
$$;

-- 10. Update Driver Current City Function (resettable daily / 12h)
CREATE OR REPLACE FUNCTION public.set_driver_current_city(
  p_driver_id TEXT,
  p_current_city TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_city_clean TEXT := NULLIF(lower(trim(COALESCE(p_current_city, ''))), '');
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF v_city_clean IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cities WHERE id = v_city_clean) THEN
    RAISE EXCEPTION 'Invalid city: %', p_current_city;
  END IF;

  UPDATE public.users
  SET current_city = v_city_clean,
      current_city_updated_at = CASE WHEN v_city_clean IS NULL THEN NULL ELSE v_now END
  WHERE id = p_driver_id;

  UPDATE public.drivers
  SET current_city = v_city_clean,
      current_city_updated_at = CASE WHEN v_city_clean IS NULL THEN NULL ELSE v_now END
  WHERE user_id = p_driver_id OR id = p_driver_id;

  RETURN jsonb_build_object(
    'success', true,
    'driver_id', p_driver_id,
    'current_city', v_city_clean,
    'updated_at', v_now
  );
END;
$$;

-- 11. Booking Notifications Table (Tracking multi-round dispatch with WhatsApp/SMS)
CREATE TABLE IF NOT EXISTS public.booking_notifications (
  id BIGSERIAL PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  driver_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  channel TEXT NOT NULL, -- 'push', 'whatsapp', 'sms'
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'sent', 'delivered', 'failed', 'skipped'
  provider_message_id TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_booking_driver_round UNIQUE (booking_id, driver_id, round)
);

CREATE INDEX IF NOT EXISTS idx_booking_notif_lookup
  ON public.booking_notifications (booking_id, round, status);

-- 12. Notification Templates Table
CREATE TABLE IF NOT EXISTS public.notification_templates (
  id TEXT PRIMARY KEY,
  template_key TEXT NOT NULL,
  channel TEXT NOT NULL,
  provider_template_id TEXT,
  content_template TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO public.notification_templates (id, template_key, channel, provider_template_id, content_template, active) VALUES
  ('tpl_wa_booking_open', 'booking_open', 'whatsapp', 'actdrive_booking_open_v1', 'ActDrive: New ride available in {{pickupArea}} -> {{dropoffArea}} on {{date}} at {{time}}. Vehicle: {{carType}} ({{transmission}}). Driver pay: ₹{{driverPay}}. View: {{deepLink}}', true),
  ('tpl_sms_booking_open', 'booking_open', 'sms', 'actdrive_sms_booking_open', 'ActDrive: Ride in {{pickupArea}} -> {{dropoffArea}} on {{date}} {{time}}. Pay: Rs.{{driverPay}}. Open app: {{deepLink}}', true),
  ('tpl_wa_late_alert', 'late_driver_alert', 'whatsapp', 'actdrive_late_driver_v1', 'ActDrive Alert: Your driver for trip #{{bookingId}} may be delayed by ~{{delayMinutes}} mins. Tap here to view status, wait, or cancel with 0 fee: {{deepLink}}', true),
  ('tpl_sms_late_alert', 'late_driver_alert', 'sms', 'actdrive_sms_late_alert', 'ActDrive: Trip #{{bookingId}} driver may be delayed by ~{{delayMinutes}}m. Details: {{deepLink}}', true)
ON CONFLICT (id) DO UPDATE SET
  content_template = EXCLUDED.content_template,
  provider_template_id = EXCLUDED.provider_template_id,
  active = EXCLUDED.active;

-- 13. Server-side Trip Delay Monitoring & Owner Notification
CREATE OR REPLACE FUNCTION public.check_and_alert_trip_delays()
RETURNS TABLE(
  delayed_booking_id TEXT,
  impacted_booking_id TEXT,
  owner_id TEXT,
  delay_minutes INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_started RECORD;
  v_impacted RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_delay_mins INTEGER;
  v_travel_mins INTEGER;
  v_notif_exists BOOLEAN;
BEGIN
  -- Find started trips that have exceeded their estimated_end_datetime
  FOR v_started IN
    SELECT *
    FROM public.bookings
    WHERE status = 'started'
      AND estimated_end_datetime IS NOT NULL
      AND estimated_end_datetime < v_now
  LOOP
    v_delay_mins := round(EXTRACT(EPOCH FROM (v_now - v_started.estimated_end_datetime)) / 60);

    -- Find any next booked trip for this driver starting within 3 hours
    FOR v_impacted IN
      SELECT *
      FROM public.bookings
      WHERE driver_id = v_started.driver_id
        AND status = 'booked'
        AND id != v_started.id
        AND public.parse_booking_pickup_time(start_datetime, date, time) > v_started.estimated_end_datetime
        AND public.parse_booking_pickup_time(start_datetime, date, time) < v_now + interval '3 hours'
    LOOP
      v_travel_mins := public.get_travel_time(v_started.drop_city, v_impacted.city);
      -- Check if already alerted in the last 30 minutes
      SELECT EXISTS(
        SELECT 1 FROM public.notifications
        WHERE user_id = v_impacted.owner_id
          AND type = 'driver_delay_alert'
          AND booking_id = v_impacted.id
          AND created_at > v_now - interval '30 minutes'
      ) INTO v_notif_exists;

      IF NOT v_notif_exists THEN
        INSERT INTO public.notifications (
          user_id,
          title,
          message,
          type,
          booking_id,
          data,
          created_at
        ) VALUES (
          v_impacted.owner_id,
          'Driver Running Late Alert ⏱️',
          'Your driver is currently finishing an ongoing trip and may be delayed by approximately ' ||
          (v_delay_mins + v_travel_mins) || ' minutes for booking #' || v_impacted.id ||
          '. You can choose to wait or cancel with zero penalty.',
          'driver_delay_alert',
          v_impacted.id,
          jsonb_build_object(
            'bookingId', v_impacted.id,
            'driverId', v_started.driver_id,
            'delayMinutes', v_delay_mins + v_travel_mins,
            'allowFreeCancellation', true
          ),
          v_now
        );

        RETURN QUERY SELECT v_started.id, v_impacted.id, v_impacted.owner_id, v_delay_mins + v_travel_mins;
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

-- 14. Enable RLS and add policies
ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.city_pair_durations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_city_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Anyone can read active cities') THEN
    CREATE POLICY "Anyone can read active cities" ON public.cities FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Anyone can read city durations') THEN
    CREATE POLICY "Anyone can read city durations" ON public.city_pair_durations FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Drivers can read own city changes') THEN
    CREATE POLICY "Drivers can read own city changes" ON public.driver_city_changes FOR SELECT USING (driver_id = auth.uid()::text);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Drivers can read own booking notifications') THEN
    CREATE POLICY "Drivers can read own booking notifications" ON public.booking_notifications FOR SELECT USING (driver_id = auth.uid()::text);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Anyone can read notification templates') THEN
    CREATE POLICY "Anyone can read notification templates" ON public.notification_templates FOR SELECT USING (true);
  END IF;
END $$;

