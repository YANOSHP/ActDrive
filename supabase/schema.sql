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


