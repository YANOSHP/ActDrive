-- Ensure new driver rows always start as unapproved drafts, never auto-approved.
ALTER TABLE public.drivers
  ALTER COLUMN status SET DEFAULT 'draft',
  ALTER COLUMN approved SET DEFAULT FALSE,
  ALTER COLUMN online SET DEFAULT FALSE;
