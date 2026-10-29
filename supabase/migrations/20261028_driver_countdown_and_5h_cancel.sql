-- Migration: Driver 5-Hour Cancellation Rule & Reopening Priority
-- Enforces:
-- 1. Direct cancellation allowed if > 5 hours remaining before pickup
-- 2. Cancellation request required if <= 5 hours remaining
-- 3. If owner approves request (<= 5 hours), booking is reopened with 'urgent' priority.

-- 1. Direct Driver Cancellation RPC (> 5 hours before pickup)
CREATE OR REPLACE FUNCTION public.driver_direct_cancel(
  p_booking_id TEXT,
  p_reason TEXT DEFAULT 'Driver cancelled (>5h notice)',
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
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
  v_pickup_time TIMESTAMPTZ;
BEGIN
  -- 1. Verify Caller
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: User not authenticated';
  END IF;

  -- 2. Lock Booking Row
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking #% not found', p_booking_id;
  END IF;

  -- Verify caller is the assigned driver
  IF v_booking.driver_id IS NULL OR v_booking.driver_id != v_caller THEN
    RAISE EXCEPTION 'Unauthorized: Only the assigned driver can cancel this trip';
  END IF;

  IF v_booking.status NOT IN ('booked', 'confirmed') THEN
    RAISE EXCEPTION 'Only active booked trips can be cancelled. Current status: %', v_booking.status;
  END IF;

  -- 3. Calculate Pickup Time & Enforce 5-Hour Rule
  BEGIN
    v_pickup_time := (v_booking.date || ' ' || COALESCE(v_booking.time, '00:00'))::TIMESTAMPTZ;
  EXCEPTION WHEN OTHERS THEN
    v_pickup_time := v_now + interval '6 hours'; -- fallback if date format is unusual
  END;

  IF v_pickup_time <= (v_now + interval '5 hours') THEN
    RAISE EXCEPTION 'Direct cancellation is not allowed within 5 hours of pickup. Please submit a cancellation request for owner approval.';
  END IF;

  -- 4. Mark session to bypass direct cancel trigger
  PERFORM set_config('actdrive.in_rpc', 'true', true);

  -- 5. Re-open booking for normal reassignment (> 5 hours)
  UPDATE public.bookings
  SET
    status = 'open',
    driver_id = NULL,
    driver_name = NULL,
    driver_phone = NULL,
    priority = 'normal',
    is_urgent = FALSE,
    reopened_at = v_now,
    reopened_from_driver = v_caller,
    excluded_driver_ids = array_append(COALESCE(excluded_driver_ids, '{}'::TEXT[]), v_caller),
    cancelled_by = 'driver',
    cancel_reason = p_reason,
    cancelled_at = v_now,
    updated_at = v_now
  WHERE id = p_booking_id;

  -- 6. Notify Car Owner
  IF v_booking.owner_id IS NOT NULL THEN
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
      'Driver Cancelled Ride (>5h Notice) ℹ️',
      'Driver ' || COALESCE(v_booking.driver_name, 'Driver') || ' cancelled booking #' || p_booking_id || ' with more than 5 hours notice. The trip has been automatically re-opened for other drivers.',
      'ride_cancelled',
      p_booking_id,
      FALSE,
      jsonb_build_object(
        'bookingId', p_booking_id,
        'cancelledBy', 'driver',
        'reason', p_reason
      ),
      v_now
    );
  END IF;

  -- 7. Audit Log Entry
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
    'driver_direct_cancelled',
    p_booking_id,
    jsonb_build_object(
      'booking_id', p_booking_id,
      'driver_id', v_caller,
      'reason', p_reason,
      'notice_hours_remaining', EXTRACT(EPOCH FROM (v_pickup_time - v_now)) / 3600
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'status', 'open',
    'cancelled_by', 'driver'
  );
END;
$$;

-- 2. Update decide_cancellation to mark urgent when remaining time <= 5 hours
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
  v_is_urgent BOOLEAN;
  v_pickup_time TIMESTAMPTZ;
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
    -- If remaining time <= 5 hours, mark as 'urgent'!
    BEGIN
      v_pickup_time := (v_booking.date || ' ' || COALESCE(v_booking.time, '00:00'))::TIMESTAMPTZ;
    EXCEPTION WHEN OTHERS THEN
      v_pickup_time := v_now + interval '1 hour';
    END;

    IF v_pickup_time <= (v_now + interval '5 hours') OR v_booking.is_urgent IS TRUE OR v_booking.priority = 'urgent' THEN
      v_new_priority := 'urgent';
      v_is_urgent := TRUE;
    ELSE
      v_new_priority := 'high';
      v_is_urgent := FALSE;
    END IF;

    -- C. Re-open Booking
    UPDATE public.bookings
    SET
      status = 'open',
      driver_id = NULL,
      driver_name = NULL,
      driver_phone = NULL,
      priority = v_new_priority,
      is_urgent = v_is_urgent,
      reopened_at = v_now,
      reopened_from_driver = v_request.driver_id,
      excluded_driver_ids = array_append(COALESCE(excluded_driver_ids, '{}'::TEXT[]), v_request.driver_id),
      cancelled_by = 'driver',
      cancel_reason = v_request.reason,
      cancelled_at = v_now,
      updated_at = v_now
    WHERE id = v_booking.id;

    -- D. Notify Driver: Cancellation Request Approved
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
      'Cancellation Request Approved',
      'Your cancellation request for booking #' || v_booking.id || ' was approved. You are unassigned.',
      'cancel_approved',
      v_booking.id,
      FALSE,
      jsonb_build_object(
        'requestId', p_request_id,
        'bookingId', v_booking.id,
        'status', 'approved'
      ),
      v_now
    );

    -- E. Broadcast to Available Drivers if Urgent
    IF v_is_urgent THEN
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
        'Urgent Booking Available! 🚨',
        'Urgent trip from ' || v_booking.pickup_area || ' to ' || v_booking.dropoff_area || ' needs an immediate driver. Earn ₹' || COALESCE(v_booking.driver_pay, 0) || '!',
        'urgent_booking',
        v_booking.id,
        FALSE,
        jsonb_build_object('bookingId', v_booking.id, 'priority', 'urgent'),
        v_now
      );
    END IF;

  ELSE
    -- F. Decision is Reject: Driver stays assigned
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

    -- Notify Driver: Cancellation Request Rejected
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
      'Cancellation Request Rejected',
      'The car owner has rejected your cancellation request for booking #' || v_booking.id || '. Please proceed with the scheduled pickup.',
      'cancel_rejected',
      v_booking.id,
      FALSE,
      jsonb_build_object(
        'requestId', p_request_id,
        'bookingId', v_booking.id,
        'status', 'rejected'
      ),
      v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'status', CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
    'priority', v_new_priority
  );
END;
$$;

