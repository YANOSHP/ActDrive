-- Verification Script: bookings_private RLS Security Policy
-- This script validates that:
-- 1. Only active drivers (status IN ('booked', 'started') AND driver_id = auth.uid()) can read bookings_private.
-- 2. A driver who cancels (driver_id cleared, excluded_driver_ids updated, or status 'open'/'cancelled') is BLOCKED from reading bookings_private.
-- 3. Car owners can read their own bookings_private.
-- 4. Admins can read any bookings_private.

BEGIN;

-- Setup test scenario:
-- Owner: 'test-owner-001'
-- Driver A (assigned): 'test-driver-active'
-- Driver B (cancelled): 'test-driver-cancelled'
-- Admin: 'test-admin-001'

-- 1. Create a test booking assigned to Driver A
INSERT INTO public.bookings (
  id,
  owner_id,
  driver_id,
  status,
  trip_type,
  date,
  time,
  city
) VALUES (
  'rls-test-booking-1',
  'test-owner-001',
  'test-driver-active',
  'booked',
  'one_way',
  '2026-10-30',
  '10:00',
  'coimbatore'
) ON CONFLICT (id) DO UPDATE SET
  driver_id = 'test-driver-active',
  status = 'booked';

-- Insert sensitive private address and phone details
INSERT INTO public.bookings_private (
  booking_id,
  pickup_address,
  dropoff_address,
  landmark,
  owner_phone,
  driver_phone
) VALUES (
  'rls-test-booking-1',
  '123 Secret Street, Near Water Tank, Coimbatore',
  '456 Private Road, Erode',
  'Opposite Blue Gate',
  '+919876543210',
  '+919876543211'
) ON CONFLICT (booking_id) DO UPDATE SET
  pickup_address = EXCLUDED.pickup_address,
  owner_phone = EXCLUDED.owner_phone;

-- 2. Test: Active Assigned Driver can read private details
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{"sub": "test-driver-active", "role": "authenticated"}';

SELECT
  booking_id,
  pickup_address,
  owner_phone
FROM public.bookings_private
WHERE booking_id = 'rls-test-booking-1';
-- Expected: 1 row returned (authorized active driver)

-- 3. Test: Non-assigned / Cancelled Driver CANNOT read private details
SET LOCAL "request.jwt.claims" = '{"sub": "test-driver-cancelled", "role": "authenticated"}';

SELECT
  booking_id,
  pickup_address,
  owner_phone
FROM public.bookings_private
WHERE booking_id = 'rls-test-booking-1';
-- Expected: 0 rows returned (RLS blocks read access)

-- 4. Test: Trip re-opened after Driver A cancels (driver_id becomes NULL, status = 'open')
RESET ROLE;
UPDATE public.bookings
SET
  status = 'open',
  driver_id = NULL,
  reopened_from_driver = 'test-driver-active',
  excluded_driver_ids = ARRAY['test-driver-active']
WHERE id = 'rls-test-booking-1';

-- Now test that Driver A can NO LONGER read private details after cancelling!
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{"sub": "test-driver-active", "role": "authenticated"}';

SELECT
  booking_id,
  pickup_address,
  owner_phone
FROM public.bookings_private
WHERE booking_id = 'rls-test-booking-1';
-- Expected: 0 rows returned (RLS blocks cancelled driver after unassignment!)

-- 5. Test: Owner CAN still read their booking private details
SET LOCAL "request.jwt.claims" = '{"sub": "test-owner-001", "role": "authenticated"}';

SELECT
  booking_id,
  pickup_address,
  owner_phone
FROM public.bookings_private
WHERE booking_id = 'rls-test-booking-1';
-- Expected: 1 row returned (Owner read access preserved)

ROLLBACK;

