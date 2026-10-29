-- Migration: Add cancellation attribution columns to public.bookings
-- Tracks who cancelled the booking, the reason, and the timestamp.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS cancelled_by TEXT, -- 'owner' | 'driver' | 'admin'
  ADD COLUMN IF NOT EXISTS cancelled_by_id TEXT,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- Add comments for documentation
COMMENT ON COLUMN public.bookings.cancelled_by IS 'Who cancelled the booking: owner, driver, or admin';
COMMENT ON COLUMN public.bookings.cancelled_by_id IS 'User ID of the person who initiated cancellation';
COMMENT ON COLUMN public.bookings.cancel_reason IS 'Reason specified for cancellation';
COMMENT ON COLUMN public.bookings.cancelled_at IS 'When the booking was cancelled';

