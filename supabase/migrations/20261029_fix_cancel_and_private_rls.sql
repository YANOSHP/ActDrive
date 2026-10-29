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
      '🚫 Ride Cancelled by Owner',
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

