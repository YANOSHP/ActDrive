-- Add missing city-routing and notification opt-in columns to public.drivers and public.users
-- and refresh PostgREST schema cache.

ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS also_serves_cities TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS current_city TEXT,
  ADD COLUMN IF NOT EXISTS current_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS home_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS sms_opt_in BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS sandbox_joined BOOLEAN DEFAULT FALSE;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS also_serves_cities TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS current_city TEXT,
  ADD COLUMN IF NOT EXISTS current_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS home_city_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS sms_opt_in BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS sandbox_joined BOOLEAN DEFAULT FALSE;

NOTIFY pgrst, 'reload schema';
