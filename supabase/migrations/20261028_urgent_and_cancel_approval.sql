-- ==============================================================================
-- Migration: 20261028_urgent_and_cancel_approval.sql
-- Urgent Bookings + Owner-Approved Driver Cancellation + Re-Open Priority Flow
-- ==============================================================================

-- 0. Ensure Notifications Table exists (Real-time in-app & cross-device alerts)
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  user_id TEXT NOT NULL, -- Target user UID, 'all_drivers', or 'all_owners'
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL,
  booking_id TEXT,
  read BOOLEAN DEFAULT FALSE,
  data JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'notifications' AND policyname = 'Allow public all on notifications'
  ) THEN
    CREATE POLICY "Allow public all on notifications" ON public.notifications FOR ALL USING (true);
  END IF;
END $$;

-- 1. Extend public.bookings with Urgent & Re-open fields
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

-- 2. Trigger: Set priority = 'urgent' before insert when is_urgent is true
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

-- 3. Trigger: Notify drivers when an urgent booking is created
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

-- 4. Cancellation Requests Table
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

-- Partial Unique Index: Only ONE pending or escalated cancellation request per booking
CREATE UNIQUE INDEX IF NOT EXISTS idx_cancel_requests_active_booking
  ON public.cancel_requests(booking_id)
  WHERE status IN ('pending', 'escalated');

-- 5. Trigger: Block Driver from directly setting status = 'cancelled' or resetting to 'open'
CREATE OR REPLACE FUNCTION public.fn_block_driver_direct_cancel()
RETURNS TRIGGER AS $$
DECLARE
  v_caller TEXT := COALESCE(auth.uid()::TEXT, current_setting('actdrive.caller_id', true));
  v_in_rpc BOOLEAN := current_setting('actdrive.in_rpc', true) = 'true';
  v_caller_role TEXT := NULL;
BEGIN
  -- Allow if operation is performed inside sanctioned security definer RPC
  IF v_in_rpc THEN
    RETURN NEW;
  END IF;

  IF v_caller IS NOT NULL THEN
    SELECT role INTO v_caller_role FROM public.users WHERE id = v_caller;
  END IF;

  -- Block drivers from directly cancelling bookings
  IF NEW.status = 'cancelled' THEN
    IF (v_caller IS NOT NULL AND (v_caller = OLD.driver_id OR v_caller_role = 'driver')) THEN
      RAISE EXCEPTION 'Drivers cannot cancel bookings directly. Please request cancellation with owner approval.';
    END IF;

    -- If this is an assigned driver booking and caller is not the owner or admin
    IF OLD.driver_id IS NOT NULL AND v_caller IS NOT NULL AND v_caller != OLD.owner_id AND v_caller_role != 'admin' THEN
      RAISE EXCEPTION 'Drivers cannot cancel bookings directly. Please request cancellation with owner approval.';
    END IF;
  END IF;

  -- Block drivers from directly unassigning themselves back to 'open'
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

-- 6. RPC: Request Driver Cancellation
-- Called by driver when they want to cancel an assigned booking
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
  -- 1. Validate Caller
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  -- 2. Validate Reason Length (3 to 500 characters)
  IF length(trim(p_reason)) < 3 OR length(p_reason) > 500 THEN
    RAISE EXCEPTION 'Cancellation reason must be between 3 and 500 characters';
  END IF;

  -- 3. Row Lock Booking FOR UPDATE
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  -- 4. Check Caller is assigned driver or admin
  SELECT role INTO v_caller_role FROM public.users WHERE id = v_caller;

  IF v_booking.driver_id != v_caller AND v_caller_role != 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: Only the assigned driver can request cancellation';
  END IF;

  -- 5. Validate Current Booking Status (must be booked/confirmed)
  IF v_booking.status NOT IN ('booked', 'confirmed') THEN
    RAISE EXCEPTION 'Cancellation can only be requested for booked trips. Current status: %', v_booking.status;
  END IF;

  -- 6. Check for Existing Active Request
  IF EXISTS (
    SELECT 1 FROM public.cancel_requests
    WHERE booking_id = p_booking_id AND status IN ('pending', 'escalated')
  ) THEN
    RAISE EXCEPTION 'A cancellation request is already pending or escalated for this booking';
  END IF;

  -- 7. Calculate Response Window:
  -- 10 minutes if pickup is within 2 hours, otherwise 30 minutes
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

  -- 8. Mark Session Context to bypass direct cancellation guard trigger
  PERFORM set_config('actdrive.in_rpc', 'true', true);

  -- 9. Update Booking Status to 'cancel_requested'
  UPDATE public.bookings
  SET
    status = 'cancel_requested',
    updated_at = v_now
  WHERE id = p_booking_id;

  -- 10. Insert Cancel Request Record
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

  -- 11. Instant Notification for the Car Owner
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

  -- 12. Audit Log Entry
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

-- 7. RPC: Decide Cancellation (Owner or Admin Approval / Rejection)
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
  v_driver RECORD;
BEGIN
  -- 1. Validate Caller
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  -- 2. Lock Cancellation Request Row FOR UPDATE
  SELECT * INTO v_request
  FROM public.cancel_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request % not found', p_request_id;
  END IF;

  -- Acceptance Test 7: Second decision on already decided request must fail
  IF v_request.status NOT IN ('pending', 'escalated') THEN
    RAISE EXCEPTION 'Cancellation request has already been decided with status: %', v_request.status;
  END IF;

  -- 3. Lock Booking Row FOR UPDATE
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = v_request.booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', v_request.booking_id;
  END IF;

  -- 4. Check Caller Role & Permission
  -- Acceptance Test 8: A non-owner, non-admin user calling decide_cancellation fails
  SELECT role, roles INTO v_caller_role, v_caller_roles
  FROM public.users
  WHERE id = v_caller;

  v_is_owner := (v_caller = v_booking.owner_id);
  v_is_admin := (v_caller_role = 'admin' OR 'admin' = ANY(COALESCE(v_caller_roles, ARRAY[]::TEXT[])));

  IF NOT (v_is_owner OR v_is_admin) THEN
    RAISE EXCEPTION 'Unauthorized: Only the booking owner or an admin can decide cancellation';
  END IF;

  -- 5. Bypass direct cancel trigger in session
  PERFORM set_config('actdrive.in_rpc', 'true', true);

  -- 6. Process Decision
  IF p_approve IS TRUE THEN
    -- A. Update Request Status to 'approved'
    UPDATE public.cancel_requests
    SET
      status = 'approved',
      decided_at = v_now,
      decided_by = v_caller
    WHERE id = p_request_id;

    -- B. Determine new priority:
    -- If booking was urgent, stay 'urgent'; otherwise elevate to 'high'
    v_new_priority := CASE
      WHEN v_booking.is_urgent IS TRUE OR v_booking.priority = 'urgent' THEN 'urgent'
      ELSE 'high'
    END;

    -- C. Re-open Booking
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

    -- D. Notify Driver that cancellation is approved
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

    -- E. Notify all other available drivers about the re-opened trip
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

    -- F. Audit Log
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
    -- REJECT CANCELLATION
    -- A. Update Request Status to 'rejected'
    UPDATE public.cancel_requests
    SET
      status = 'rejected',
      decided_at = v_now,
      decided_by = v_caller
    WHERE id = p_request_id;

    -- B. Return Booking back to 'booked' (confirmed)
    UPDATE public.bookings
    SET
      status = 'booked',
      updated_at = v_now
    WHERE id = v_booking.id;

    -- C. Notify Driver that cancellation was rejected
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

    -- D. Audit Log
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

-- 8. RPC: Accept Booking with Excluded Drivers Guard & Row Lock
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
  -- Lock row FOR UPDATE to avoid race conditions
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

  -- Enforce: Excluded driver cannot accept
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

-- 9. Function: Escalate Stale Cancel Requests (Owner did not respond in time)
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
    -- 1. Mark as escalated
    UPDATE public.cancel_requests
    SET status = 'escalated'
    WHERE id = v_rec.id;

    -- 2. Notify Driver that request is escalated to Admin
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

    -- 3. Notify Every Admin exactly ONCE per request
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

    -- 4. Audit Log Entry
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

-- 10. Realtime Publications
ALTER PUBLICATION supabase_realtime ADD TABLE public.cancel_requests;

-- 11. Row Level Security Policies for cancel_requests
ALTER TABLE public.cancel_requests ENABLE ROW LEVEL SECURITY;

-- Reading: driver, owner, or admins can view cancel_requests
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
    -- Allow demo role switcher / anon read for development testing
    OR auth.role() = 'anon'
  );

-- Direct client INSERT / UPDATE / DELETE are intentionally disallowed by RLS.
-- All modifications must happen through the security definer RPCs!

