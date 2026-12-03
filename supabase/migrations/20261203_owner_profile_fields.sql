-- ActDrive Migration: Owner Profile Setup Fields
-- Adds address, gender, emergency_phone, and profile_completed to public.users.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS emergency_phone TEXT,
  ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN NOT NULL DEFAULT false;

-- Mark seeded demo owners and already-complete owner accounts as profile_completed = true
UPDATE public.users
SET profile_completed = true
WHERE role = 'owner'
  AND (
    id LIKE 'demo-%'
    OR (
      COALESCE(trim(name), '') <> ''
      AND COALESCE(trim(city), '') <> ''
      AND COALESCE(trim(address), '') <> ''
    )
  );
