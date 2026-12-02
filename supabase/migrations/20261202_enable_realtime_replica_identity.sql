-- Ensure all core realtime tables broadcast full row data on UPDATE/DELETE
-- so filtered Supabase Realtime subscriptions (owner_id, driver_id, etc.) fire reliably.
ALTER TABLE public.bookings REPLICA IDENTITY FULL;
ALTER TABLE public.drivers REPLICA IDENTITY FULL;
ALTER TABLE public.users REPLICA IDENTITY FULL;
ALTER TABLE public.cancel_requests REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.config REPLICA IDENTITY FULL;
