-- ==============================================================================
-- ActDrive PostgreSQL Schema for Supabase
-- Run this script in the Supabase SQL Editor (Dashboard -> SQL Editor -> New Query)
-- ==============================================================================

-- 1. Sequence for human-readable sequential booking IDs (starts at 1001)
CREATE SEQUENCE IF NOT EXISTS booking_id_seq START 1001;

-- 2. Bookings Table (Core ride bookings)
CREATE TABLE IF NOT EXISTS public.bookings (
  id TEXT PRIMARY KEY DEFAULT nextval('booking_id_seq')::TEXT,
  owner_id TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  driver_id TEXT,
  driver_name TEXT,
  driver_phone TEXT,
  city TEXT NOT NULL,
  state TEXT,
  
  -- Trip details
  trip_type TEXT NOT NULL, -- 'local' | 'long' | 'one_way' | 'round_trip'
  sub_trip_mode TEXT DEFAULT 'one_way', -- 'one_way' | 'round_trip'
  duration_days INTEGER DEFAULT 1,
  duration_hours NUMERIC DEFAULT 2,
  
  pickup JSONB NOT NULL,
  drop_location JSONB,
  start_datetime TEXT NOT NULL,
  end_datetime TEXT,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  
  -- Vehicle
  car JSONB NOT NULL,
  pickup_area TEXT NOT NULL,
  dropoff_area TEXT NOT NULL,
  car_type TEXT NOT NULL,
  transmission TEXT NOT NULL,
  
  -- Rate and Fare structure
  board_type TEXT, -- 'own' | 't_board'
  days INTEGER DEFAULT 1,
  rate_per_day NUMERIC,
  total_pay NUMERIC,
  price NUMERIC NOT NULL,
  driver_pay NUMERIC NOT NULL,
  fare_summary JSONB,
  
  -- Obligations & Disclaimers
  meals_acknowledged BOOLEAN DEFAULT FALSE,
  return_transport_acknowledged BOOLEAN DEFAULT FALSE,
  shelter_note_shown BOOLEAN DEFAULT FALSE,
  overtime_rule_applied TEXT,
  
  -- Status & Lifecycle
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'booked' | 'started' | 'completed' | 'cancelled'
  extensions JSONB DEFAULT '[]'::JSONB,
  is_extended BOOLEAN DEFAULT FALSE,
  rating NUMERIC,
  
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Bookings Private Table (Sensitive address & contact info)
CREATE TABLE IF NOT EXISTS public.bookings_private (
  booking_id TEXT PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  pickup_address TEXT NOT NULL,
  dropoff_address TEXT NOT NULL,
  owner_phone TEXT NOT NULL,
  landmark TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. Users Table (Owners, Drivers, Admins)
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'owner', -- 'owner' | 'driver' | 'admin'
  roles TEXT[] DEFAULT ARRAY['owner']::TEXT[],
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  saved_cars JSONB DEFAULT '[]'::JSONB,
  business_details JSONB,
  settings JSONB DEFAULT '{}'::JSONB,
  dpdp_consent_given BOOLEAN DEFAULT TRUE,
  dpdp_consent_timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  last_login_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. Drivers Table (Driver profiles, verification, status)
CREATE TABLE IF NOT EXISTS public.drivers (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  status TEXT DEFAULT 'approved', -- 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected'
  approved BOOLEAN DEFAULT TRUE,
  online BOOLEAN DEFAULT TRUE,
  rating NUMERIC DEFAULT 5.0,
  total_rides INTEGER DEFAULT 0,
  licence_number TEXT,
  licence_photo_url TEXT,
  id_photo_url TEXT,
  personal JSONB,
  identity JSONB,
  licence JSONB,
  has_vehicle BOOLEAN DEFAULT FALSE,
  vehicle JSONB,
  payout JSONB,
  documents JSONB DEFAULT '{}'::JSONB,
  dpdp_consent_given BOOLEAN DEFAULT TRUE,
  dpdp_consent_timestamp TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  reviewed_by TEXT,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 6. Config Table (Rate card, platform fee settings)
CREATE TABLE IF NOT EXISTS public.config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_by TEXT,
  updated_by_name TEXT
);

-- Default Rate Card Configuration
INSERT INTO public.config (key, value)
VALUES (
  'rates',
  '{
    "local": { "own": 1300, "t": 1000 },
    "long": { "own": 1500, "t": 1200 },
    "currency": "₹",
    "dayHours": 12,
    "overtimeRatePerHour": null,
    "overtimeAfterHours": 12
  }'::JSONB
)
ON CONFLICT (key) DO NOTHING;

-- Default Fee Settings Configuration
INSERT INTO public.config (key, value)
VALUES (
  'fees',
  '{
    "gstRate": 18,
    "gstEnabled": false,
    "nightAllowancePerNight": 300,
    "longTripFoodStayPerDay": 500,
    "fees": [
      { "id": "app_fee", "label": "ActDrive Fee", "type": "fixed", "value": 49, "enabled": true, "appliesTo": "all" },
      { "id": "secure_fee", "label": "Secure Fee", "type": "fixed", "value": 29, "enabled": true, "appliesTo": "all" },
      { "id": "conv_fee", "label": "Convenience Fee", "type": "fixed", "value": 19, "enabled": true, "appliesTo": "all" }
    ]
  }'::JSONB
)
ON CONFLICT (key) DO NOTHING;

-- 7. Audit Logs Table (Admin activity log)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,

  admin_uid TEXT NOT NULL,
  admin_name_or_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_uid TEXT,
  details JSONB,
  timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 8. Enable PostgreSQL Realtime Publications
-- This ensures instant live broadcasts across all clients
ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
ALTER PUBLICATION supabase_realtime ADD TABLE public.drivers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.users;
ALTER PUBLICATION supabase_realtime ADD TABLE public.config;

-- 9. Row Level Security (RLS) Policies
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read on bookings" ON public.bookings FOR SELECT USING (true);
CREATE POLICY "Allow public insert on bookings" ON public.bookings FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update on bookings" ON public.bookings FOR UPDATE USING (true);
CREATE POLICY "Allow public delete on bookings" ON public.bookings FOR DELETE USING (true);

CREATE POLICY "Allow public all on bookings_private" ON public.bookings_private FOR ALL USING (true);
CREATE POLICY "Allow public all on users" ON public.users FOR ALL USING (true);
CREATE POLICY "Allow public all on drivers" ON public.drivers FOR ALL USING (true);
CREATE POLICY "Allow public all on config" ON public.config FOR ALL USING (true);
CREATE POLICY "Allow public all on audit_logs" ON public.audit_logs FOR ALL USING (true);

-- 10. Supabase Storage Setup (Buckets & Policies for documents and avatars)
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Allow public read on storage documents" ON storage.objects
  FOR SELECT USING (bucket_id = 'documents');

CREATE POLICY "Allow public insert on storage documents" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'documents');

CREATE POLICY "Allow public update on storage documents" ON storage.objects
  FOR UPDATE USING (bucket_id = 'documents');

CREATE POLICY "Allow public delete on storage documents" ON storage.objects
  FOR DELETE USING (bucket_id = 'documents');

-- 11. Insert Demo Users & Profiles
INSERT INTO public.users (id, name, phone, email, role, roles, city, state)
VALUES 
  ('demo-owner-uid', 'Alex Sharma', '+919876543210', 'owner@actdrive.com', 'owner', ARRAY['owner'], 'Coimbatore', 'Tamil Nadu'),
  ('demo-driver-uid', 'Rajesh Verma', '+919876543211', 'driver@actdrive.com', 'driver', ARRAY['driver'], 'Coimbatore', 'Tamil Nadu'),
  ('demo-admin-uid', 'Sarah Kapoor', '+919876543212', 'admin@actdrive.com', 'admin', ARRAY['admin', 'owner'], 'Coimbatore', 'Tamil Nadu')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  city = EXCLUDED.city;

INSERT INTO public.drivers (id, user_id, status, approved, online, rating, total_rides, licence_number)
VALUES 
  ('demo-driver-uid', 'demo-driver-uid', 'approved', true, true, 5.0, 0, 'TN3820220012345')
ON CONFLICT (id) DO NOTHING;

-- 12. Notifications Table (Real-time in-app & cross-device alerts)
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  user_id TEXT NOT NULL, -- Target user UID, 'all_drivers', or 'all_owners'
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL, -- 'booking_created' | 'driver_accepted' | 'ride_started' | 'ride_completed' | 'ride_cancelled' | 'system'
  booking_id TEXT,
  read BOOLEAN DEFAULT FALSE,
  data JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow public all on notifications" ON public.notifications FOR ALL USING (true);

-- ==============================================================================
-- 13. Urgent Bookings, Driver Cancellation Approval & Re-open Priority
-- ==============================================================================

-- Extend public.bookings
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS is_urgent BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS reopened_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reopened_from_driver TEXT,
  ADD COLUMN IF NOT EXISTS excluded_driver_ids TEXT[] DEFAULT '{}'::TEXT[];

-- Check constraint on priority (normal | high | urgent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_priority_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_priority_check
      CHECK (priority IN ('normal', 'high', 'urgent'));
  END IF;
END $$;

-- Trigger: Set priority = 'urgent' before insert when is_urgent is true
CREATE OR REPLACE FUNCTION public.fn_set_booking_priority()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_urgent IS TRUE THEN
    NEW.priority := 'urgent';
  ELSIF NEW.priority IS NULL THEN
    NEW.priority := 'normal';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_booking_priority ON public.bookings;
CREATE TRIGGER trg_booking_priority
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_set_booking_priority();

-- Trigger: Notify drivers when an urgent booking is created
CREATE OR REPLACE FUNCTION public.fn_notify_urgent_booking()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_urgent IS TRUE OR NEW.priority = 'urgent' THEN
    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      'all_drivers',
      '🚨 URGENT Ride Alert!',
      'Urgent booking #' || NEW.id || ' in ' || COALESCE(NEW.city, 'your area') || ' (' || NEW.pickup_area || ' → ' || NEW.dropoff_area || ') · Earn ₹' || NEW.driver_pay || '. Tap to accept immediately.',
      'urgent_booking',
      NEW.id,
      FALSE,
      jsonb_build_object(
        'bookingId', NEW.id,
        'isUrgent', true,
        'city', NEW.city,
        'pickupArea', NEW.pickup_area,
        'dropoffArea', NEW.dropoff_area,
        'price', NEW.price,
        'driverPay', NEW.driver_pay,
        'date', NEW.date,
        'time', NEW.time
      ),
      timezone('utc'::TEXT, now())
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_notify_urgent_booking ON public.bookings;
CREATE TRIGGER trg_notify_urgent_booking
  AFTER INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_notify_urgent_booking();

-- 14. Cancellation Requests Table
CREATE TABLE IF NOT EXISTS public.cancel_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id TEXT NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  driver_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_at TIMESTAMPTZ DEFAULT timezone('utc'::TEXT, now()) NOT NULL,
  respond_by TIMESTAMPTZ NOT NULL,
  decided_at TIMESTAMPTZ,
  decided_by TEXT,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::TEXT, now()) NOT NULL,
  CONSTRAINT cancel_requests_status_check
    CHECK (status IN ('pending', 'approved', 'rejected', 'escalated', 'expired'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cancel_requests_active_booking
  ON public.cancel_requests(booking_id)
  WHERE status IN ('pending', 'escalated');

-- Trigger: Block Driver from directly setting status = 'cancelled' or unassigning to 'open'
CREATE OR REPLACE FUNCTION public.fn_block_driver_direct_cancel()
RETURNS TRIGGER AS $$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, current_setting('actdrive.caller_id', true));
  v_in_rpc BOOLEAN := current_setting('actdrive.in_rpc', true) = 'true';
  v_caller_role TEXT := NULL;
BEGIN
  IF v_in_rpc THEN
    RETURN NEW;
  END IF;

  IF v_caller IS NOT NULL THEN
    SELECT role INTO v_caller_role FROM public.users WHERE id = v_caller;
  END IF;

  IF NEW.status = 'cancelled' THEN
    IF (v_caller IS NOT NULL AND (v_caller = OLD.driver_id OR v_caller_role = 'driver')) THEN
      RAISE EXCEPTION 'Drivers cannot cancel bookings directly. Please request cancellation with owner approval.';
    END IF;

    IF OLD.driver_id IS NOT NULL AND v_caller IS NOT NULL AND v_caller != OLD.owner_id AND v_caller_role != 'admin' THEN
      RAISE EXCEPTION 'Drivers cannot cancel bookings directly. Please request cancellation with owner approval.';
    END IF;
  END IF;

  IF OLD.status IN ('booked', 'confirmed') AND NEW.status = 'open' THEN
    IF (v_caller IS NOT NULL AND (v_caller = OLD.driver_id OR v_caller_role = 'driver')) THEN
      RAISE EXCEPTION 'Drivers cannot unassign or re-open bookings directly. Use request_driver_cancellation.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_block_driver_direct_cancel ON public.bookings;
CREATE TRIGGER trg_block_driver_direct_cancel
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_block_driver_direct_cancel();

-- RPC: Request Driver Cancellation
CREATE OR REPLACE FUNCTION public.request_driver_cancellation(
  p_booking_id TEXT,
  p_reason TEXT,
  p_actor_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_actor_id);
  v_caller_role TEXT;
  v_booking RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
  v_pickup_time TIMESTAMPTZ;
  v_respond_by TIMESTAMPTZ;
  v_request_id UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  IF length(trim(p_reason)) < 3 OR length(p_reason) > 500 THEN
    RAISE EXCEPTION 'Cancellation reason must be between 3 and 500 characters';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  SELECT role INTO v_caller_role FROM public.users WHERE id = v_caller;

  IF v_booking.driver_id != v_caller AND v_caller_role != 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: Only the assigned driver can request cancellation';
  END IF;

  IF v_booking.status NOT IN ('booked', 'confirmed') THEN
    RAISE EXCEPTION 'Cancellation can only be requested for booked trips. Current status: %', v_booking.status;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.cancel_requests
    WHERE booking_id = p_booking_id AND status IN ('pending', 'escalated')
  ) THEN
    RAISE EXCEPTION 'A cancellation request is already pending or escalated for this booking';
  END IF;

  BEGIN
    v_pickup_time := (v_booking.date || ' ' || v_booking.time)::TIMESTAMPTZ;
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      v_pickup_time := v_booking.start_datetime::TIMESTAMPTZ;
    EXCEPTION WHEN OTHERS THEN
      v_pickup_time := v_now + interval '3 hours';
    END;
  END;

  IF v_pickup_time <= (v_now + interval '2 hours') THEN
    v_respond_by := v_now + interval '10 minutes';
  ELSE
    v_respond_by := v_now + interval '30 minutes';
  END IF;

  PERFORM set_config('actdrive.in_rpc', 'true', true);

  UPDATE public.bookings
  SET
    status = 'cancel_requested',
    updated_at = v_now
  WHERE id = p_booking_id;

  INSERT INTO public.cancel_requests (
    booking_id,
    driver_id,
    owner_id,
    reason,
    status,
    requested_at,
    respond_by
  ) VALUES (
    p_booking_id,
    v_booking.driver_id,
    v_booking.owner_id,
    p_reason,
    'pending',
    v_now,
    v_respond_by
  )
  RETURNING id INTO v_request_id;

  INSERT INTO public.notifications (
    id,
    user_id,
    title,
    message,
    type,
    booking_id,
    read,
    data,
    created_at
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_booking.owner_id,
    'Driver Requested Cancellation ⚠️',
    'Driver ' || COALESCE(v_booking.driver_name, 'Driver') || ' has requested to cancel booking #' || p_booking_id || '. Reason: "' || p_reason || '". Please respond by ' || to_char(v_respond_by, 'HH12:MI AM') || '.',
    'cancel_requested',
    p_booking_id,
    FALSE,
    jsonb_build_object(
      'requestId', v_request_id,
      'bookingId', p_booking_id,
      'driverId', v_booking.driver_id,
      'driverName', v_booking.driver_name,
      'reason', p_reason,
      'respondBy', v_respond_by
    ),
    v_now
  );

  INSERT INTO public.audit_logs (
    admin_uid,
    admin_name_or_email,
    action,
    target_uid,
    details,
    timestamp
  ) VALUES (
    v_caller,
    COALESCE(v_booking.driver_name, v_caller),
    'cancel_requested',
    p_booking_id,
    jsonb_build_object(
      'request_id', v_request_id,
      'booking_id', p_booking_id,
      'driver_id', v_booking.driver_id,
      'reason', p_reason,
      'respond_by', v_respond_by
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_request_id,
    'respond_by', v_respond_by,
    'status', 'cancel_requested'
  );
END;
$$;

-- RPC: Decide Cancellation
CREATE OR REPLACE FUNCTION public.decide_cancellation(
  p_request_id UUID,
  p_approve BOOLEAN,
  p_actor_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, p_actor_id);
  v_caller_role TEXT;
  v_caller_roles TEXT[];
  v_request RECORD;
  v_booking RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
  v_is_owner BOOLEAN;
  v_is_admin BOOLEAN;
  v_new_priority TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  SELECT * INTO v_request
  FROM public.cancel_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request % not found', p_request_id;
  END IF;

  IF v_request.status NOT IN ('pending', 'escalated') THEN
    RAISE EXCEPTION 'Cancellation request has already been decided with status: %', v_request.status;
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = v_request.booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', v_request.booking_id;
  END IF;

  SELECT role, roles INTO v_caller_role, v_caller_roles
  FROM public.users
  WHERE id = v_caller;

  v_is_owner := (v_caller = v_booking.owner_id);
  v_is_admin := (v_caller_role = 'admin' OR 'admin' = ANY(COALESCE(v_caller_roles, ARRAY[]::TEXT[])));

  IF NOT (v_is_owner OR v_is_admin) THEN
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or an admin can decide cancellation';
  END IF;

  PERFORM set_config('actdrive.in_rpc', 'true', true);

  IF p_approve IS TRUE THEN
    UPDATE public.cancel_requests
    SET
      status = 'approved',
      decided_at = v_now,
      decided_by = v_caller
    WHERE id = p_request_id;

    v_new_priority := CASE
      WHEN v_booking.is_urgent IS TRUE OR v_booking.priority = 'urgent' THEN 'urgent'
      ELSE 'high'
    END;

    UPDATE public.bookings
    SET
      status = 'open',
      driver_id = NULL,
      driver_name = NULL,
      driver_phone = NULL,
      priority = v_new_priority,
      reopened_at = v_now,
      reopened_from_driver = v_request.driver_id,
      excluded_driver_ids = array_append(COALESCE(excluded_driver_ids, '{}'::TEXT[]), v_request.driver_id),
      updated_at = v_now
    WHERE id = v_booking.id;

    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      v_request.driver_id,
      'Cancellation Approved ✅',
      'Your cancellation request for booking #' || v_booking.id || ' has been approved. The trip has been unassigned.',
      'cancel_approved',
      v_booking.id,
      FALSE,
      jsonb_build_object(
        'bookingId', v_booking.id,
        'status', 'approved',
        'decidedBy', v_caller
      ),
      v_now
    );

    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      'all_drivers',
      '⚡ High-Priority Re-opened Trip!',
      'Booking #' || v_booking.id || ' in ' || COALESCE(v_booking.city, 'your area') || ' (' || v_booking.pickup_area || ' → ' || v_booking.dropoff_area || ') is re-opened and available. Earn ₹' || v_booking.driver_pay || '.',
      'reopened_booking',
      v_booking.id,
      FALSE,
      jsonb_build_object(
        'bookingId', v_booking.id,
        'priority', v_new_priority,
        'city', v_booking.city,
        'pickupArea', v_booking.pickup_area,
        'dropoffArea', v_booking.dropoff_area,
        'driverPay', v_booking.driver_pay,
        'excludedDriverId', v_request.driver_id
      ),
      v_now
    );

    INSERT INTO public.audit_logs (
      admin_uid,
      admin_name_or_email,
      action,
      target_uid,
      details,
      timestamp
    ) VALUES (
      v_caller,
      CASE WHEN v_is_admin THEN 'admin' ELSE 'owner' END,
      'cancel_approved',
      v_booking.id,
      jsonb_build_object(
        'request_id', p_request_id,
        'booking_id', v_booking.id,
        'driver_id', v_request.driver_id,
        'decided_by', v_caller,
        'priority', v_new_priority
      ),
      v_now
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'approved',
      'booking_status', 'open',
      'priority', v_new_priority
    );

  ELSE
    UPDATE public.cancel_requests
    SET
      status = 'rejected',
      decided_at = v_now,
      decided_by = v_caller
    WHERE id = p_request_id;

    UPDATE public.bookings
    SET
      status = 'booked',
      updated_at = v_now
    WHERE id = v_booking.id;

    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      v_request.driver_id,
      'Cancellation Declined ❌',
      'Your cancellation request for booking #' || v_booking.id || ' was not approved. Please proceed with the ride as scheduled.',
      'cancel_rejected',
      v_booking.id,
      FALSE,
      jsonb_build_object(
        'bookingId', v_booking.id,
        'status', 'rejected',
        'decidedBy', v_caller
      ),
      v_now
    );

    INSERT INTO public.audit_logs (
      admin_uid,
      admin_name_or_email,
      action,
      target_uid,
      details,
      timestamp
    ) VALUES (
      v_caller,
      CASE WHEN v_is_admin THEN 'admin' ELSE 'owner' END,
      'cancel_rejected',
      v_booking.id,
      jsonb_build_object(
        'request_id', p_request_id,
        'booking_id', v_booking.id,
        'driver_id', v_request.driver_id,
        'decided_by', v_caller
      ),
      v_now
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'rejected',
      'booking_status', 'booked'
    );
  END IF;
END;
$$;

-- RPC: Accept Booking with Excluded Drivers Guard & Row Lock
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
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  IF v_booking.status != 'open' THEN
    RAISE EXCEPTION 'Booking #% is no longer open (status: %)', p_booking_id, v_booking.status;
  END IF;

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

-- Function: Escalate Stale Cancel Requests
CREATE OR REPLACE FUNCTION public.escalate_stale_cancel_requests()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
  v_rec RECORD;
  v_admin RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
BEGIN
  FOR v_rec IN
    SELECT cr.*, b.owner_name, b.driver_name, b.pickup_area, b.dropoff_area
    FROM public.cancel_requests cr
    JOIN public.bookings b ON b.id = cr.booking_id
    WHERE cr.status = 'pending' AND cr.respond_by < v_now
    FOR UPDATE OF cr
  LOOP
    UPDATE public.cancel_requests
    SET status = 'escalated'
    WHERE id = v_rec.id;

    INSERT INTO public.notifications (
      id,
      user_id,
      title,
      message,
      type,
      booking_id,
      read,
      data,
      created_at
    ) VALUES (
      gen_random_uuid()::TEXT,
      v_rec.driver_id,
      'Cancellation Escalated to Admin ⏳',
      'The owner did not respond in time for booking #' || v_rec.booking_id || '. ActDrive support has been alerted and will decide shortly.',
      'cancel_escalated',
      v_rec.booking_id,
      FALSE,
      jsonb_build_object(
        'requestId', v_rec.id,
        'bookingId', v_rec.booking_id,
        'status', 'escalated'
      ),
      v_now
    );

    FOR v_admin IN
      SELECT DISTINCT id FROM public.users
      WHERE role = 'admin' OR 'admin' = ANY(COALESCE(roles, ARRAY[]::TEXT[]))
    LOOP
      INSERT INTO public.notifications (
        id,
        user_id,
        title,
        message,
        type,
        booking_id,
        read,
        data,
        created_at
      ) VALUES (
        gen_random_uuid()::TEXT,
        v_admin.id,
        '🚨 Escalated Cancel Request',
        'Owner timed out on cancellation for booking #' || v_rec.booking_id || '. Reason: "' || v_rec.reason || '". Admin decision needed.',
        'cancel_escalated',
        v_rec.booking_id,
        FALSE,
        jsonb_build_object(
          'requestId', v_rec.id,
          'bookingId', v_rec.booking_id,
          'driverId', v_rec.driver_id,
          'driverName', v_rec.driver_name,
          'reason', v_rec.reason,
          'respondBy', v_rec.respond_by
        ),
        v_now
      );
    END LOOP;

    INSERT INTO public.audit_logs (
      admin_uid,
      admin_name_or_email,
      action,
      target_uid,
      details,
      timestamp
    ) VALUES (
      'system',
      'system_pg_cron',
      'cancel_escalated',
      v_rec.booking_id,
      jsonb_build_object(
        'request_id', v_rec.id,
        'booking_id', v_rec.booking_id,
        'driver_id', v_rec.driver_id,
        'reason', v_rec.reason,
        'timed_out_at', v_now
      ),
      v_now
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.cancel_requests;
ALTER TABLE public.cancel_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow driver, owner and admins read on cancel_requests"
  ON public.cancel_requests
  FOR SELECT
  USING (
    auth.uid()::TEXT = driver_id
    OR auth.uid()::TEXT = owner_id
    OR EXISTS (
      SELECT 1 FROM public.users
      WHERE id = auth.uid()::TEXT
        AND (role = 'admin' OR 'admin' = ANY(COALESCE(roles, ARRAY[]::TEXT[])))
    )
    OR auth.role() = 'anon'
  );

-- Cancellation attribution columns
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS cancelled_by TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_by_id TEXT,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;




-- ==============================================================================
-- 14. Booking Expiry, Escalation, Owner Actions & Analytics (2026-10-29)
-- ==============================================================================

-- Helper function: Robust pickup time parsing with Asia/Kolkata (IST) timezone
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
  IF p_start_datetime IS NOT NULL AND p_start_datetime ~ '([+-]\d{2}:?\d{2}|Z)$' THEN
    BEGIN
      RETURN p_start_datetime::TIMESTAMPTZ;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END IF;
  END IF;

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

-- Extend public.bookings table for escalation level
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

-- Analytics Table: booking_expiry_log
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

-- Analytics View: vw_booking_expiry_analytics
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

-- Auto-Expire Function: expire_unaccepted_bookings()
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
      b.car_type,
      b.board_type,
      b.priority
    FROM public.bookings b
    WHERE b.status = 'open'
      AND public.parse_booking_pickup_time(b.start_datetime, b.date, b.time) < v_now
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.bookings
    SET
      status = 'expired',
      updated_at = v_now
    WHERE id = v_rec.id;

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
        'dropoffArea', v_rec.dropoff_area,
        'reason', 'no_driver_accepted'
      ),
      v_now
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- Escalation Function: escalate_open_bookings()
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

        IF v_ratio >= 0.75 AND v_rec.escalation_level < 2 THEN
          UPDATE public.bookings
          SET
            priority = 'urgent',
            is_urgent = true,
            escalation_level = 2,
            updated_at = v_now
          WHERE id = v_rec.id;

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

        ELSIF v_ratio >= 0.50 AND v_rec.escalation_level < 1 THEN
          UPDATE public.bookings
          SET
            priority = 'high',
            escalation_level = 1,
            updated_at = v_now
          WHERE id = v_rec.id;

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

-- Owner Recovery RPCs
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

  v_current_pickup := public.parse_booking_pickup_time(v_booking.start_datetime, v_booking.date, v_booking.time);
  IF v_current_pickup IS NULL OR v_current_pickup < v_now THEN
    v_new_pickup := v_now + (p_extra_hours || ' hours')::INTERVAL;
  ELSE
    v_new_pickup := v_current_pickup + (p_extra_hours || ' hours')::INTERVAL;
  END IF;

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

-- Admin Assign Driver RPC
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

  SELECT id, name, phone INTO v_driver
  FROM public.users
  WHERE id = p_driver_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver user #% not found', p_driver_id;
  END IF;

  UPDATE public.bookings
  SET
    status = 'booked',
    driver_id = p_driver_id,
    driver_name = v_driver.name,
    driver_phone = v_driver.phone,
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
  ADD COLUMN IF NOT EXISTS sandbox_joined BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS upi_qr_url TEXT;

ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS also_serves_cities TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS current_city TEXT,
  ADD COLUMN IF NOT EXISTS current_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS home_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS sms_opt_in BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS sandbox_joined BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS upi_qr_url TEXT;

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
    'Driver Assigned! ðŸš—',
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
  ('tpl_wa_booking_open', 'booking_open', 'whatsapp', 'actdrive_booking_open_v1', 'ActDrive: New ride available in {{pickupArea}} -> {{dropoffArea}} on {{date}} at {{time}}. Vehicle: {{carType}} ({{transmission}}). Driver pay: â‚¹{{driverPay}}. View: {{deepLink}}', true),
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
          'Driver Running Late Alert â±ï¸',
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
    v_formula := 'Local 1-way: round(' || v_hours || 'h * â‚¹' || v_day_rate || ' / 12) = â‚¹' || v_driver_base;
  ELSIF p_trip_type = 'local' THEN
    -- Local Day Duty (12h standard duty)
    v_day_rate := CASE WHEN v_is_t_board THEN v_cfg.local_t_day ELSE v_cfg.local_own_day END;
    v_billed_days := GREATEST(1, round(COALESCE(p_duration_days, 1)));
    v_driver_base := v_day_rate * v_billed_days;
    v_formula := 'Local duty: ' || v_billed_days || ' day(s) Ã— â‚¹' || v_day_rate || ' = â‚¹' || v_driver_base;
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
    v_formula := 'Outstation: ' || v_billed_days || ' day(s) Ã— â‚¹' || v_day_rate || ' = â‚¹' || v_driver_base;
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
    'ðŸ“… Rescheduled Ride Available!',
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
    'â³ Booking Window Extended!',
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
    RAISE EXCEPTION 'Boosted driver pay must be greater than current pay (â‚¹%)', v_booking.driver_pay;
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
    'ðŸš€ Price Boosted on Ride #' || p_booking_id || '!',
    'Owner boosted driver pay to â‚¹' || p_new_driver_pay || ' for trip in ' || COALESCE(v_booking.city, 'your area') || ' (' || v_booking.pickup_area || ' âž” ' || v_booking.dropoff_area || '). Tap to accept now!',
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
-- ============================================================================
-- ActDrive Fix: Owner Cancellation RPC & Private Details RLS Protection
-- 1. Tighten bookings_private RLS: only owner, assigned active driver, or admin
-- 2. SECURITY DEFINER RPC: cancel_booking_by_owner
-- ============================================================================

-- 1. Tighten bookings_private RLS Policies
ALTER TABLE public.bookings_private ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all on bookings_private" ON public.bookings_private;
DROP POLICY IF EXISTS "bookings_private_select" ON public.bookings_private;
DROP POLICY IF EXISTS "bookings_private_insert" ON public.bookings_private;
DROP POLICY IF EXISTS "bookings_private_update" ON public.bookings_private;
DROP POLICY IF EXISTS "bookings_private_delete" ON public.bookings_private;

-- Read policy:
-- 1. Booking owner can always read their private details.
-- 2. Currently assigned driver on an active trip ('booked' or 'started') can read.
--    (A driver who cancelled, was excluded, or whose trip ended loses access).
-- 3. System admin can read.
CREATE POLICY "bookings_private_select" ON public.bookings_private
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = bookings_private.booking_id
        AND (
          b.owner_id = auth.uid()::TEXT
          OR (b.driver_id = auth.uid()::TEXT AND b.status IN ('booked', 'started'))
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid()::TEXT AND u.role = 'admin'
          )
        )
    )
  );

-- Insert policy: Booking owner or authenticated insert
CREATE POLICY "bookings_private_insert" ON public.bookings_private
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = bookings_private.booking_id
        AND (
          b.owner_id = auth.uid()::TEXT
          OR auth.uid() IS NOT NULL
        )
    )
    OR auth.uid() IS NULL -- Allow unauthenticated/guest booking creation flow if configured
  );

-- Update policy: Owner or Admin
CREATE POLICY "bookings_private_update" ON public.bookings_private
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = bookings_private.booking_id
        AND (
          b.owner_id = auth.uid()::TEXT
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid()::TEXT AND u.role = 'admin'
          )
        )
    )
  );

-- Delete policy: Owner or Admin
CREATE POLICY "bookings_private_delete" ON public.bookings_private
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = bookings_private.booking_id
        AND (
          b.owner_id = auth.uid()::TEXT
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid()::TEXT AND u.role = 'admin'
          )
        )
    )
  );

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

  -- Set context flag to bypass trigger block
  PERFORM set_config('actdrive.in_rpc', 'true', true);

  -- Update booking to cancelled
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

  -- Notify assigned driver if one was booked
  IF v_assigned_driver_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id,
      title,
      message,
      type,
      booking_id,
      data,
      created_at
    ) VALUES (
      v_assigned_driver_id,
      'ðŸš« Ride Cancelled by Owner',
      'The car owner has cancelled booking #' || p_booking_id || ' (' || v_reason || ').',
      'ride_cancelled',
      p_booking_id,
      jsonb_build_object(
        'bookingId', p_booking_id,
        'cancelledBy', 'owner',
        'reason', v_reason
      ),
      v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'cancelled',
    'cancelled_by', 'owner',
    'cancel_reason', v_reason
  );
END;
$$;


-- ============================================================================
-- Section: Owner Cancel, Reschedule, Expired Cancel & Modify Trip Fixes
-- ============================================================================

ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_by_id TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS last_modified_by_owner_at TIMESTAMPTZ;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS last_modified_changes TEXT[];
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS escalation_level INTEGER DEFAULT 0;

ALTER TABLE public.bookings_private ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now());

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
