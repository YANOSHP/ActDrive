-- Enforce unique non-empty phone numbers on public.users and provide a
-- lightweight pre-OTP registration lookup RPC (returns no PII).

-- 1. Unique partial index on non-empty normalized phone numbers
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique
  ON public.users (phone)
  WHERE phone IS NOT NULL AND btrim(phone) <> '';

-- 2. Pre-OTP registration & approval status check
CREATE OR REPLACE FUNCTION public.check_phone_registration(p_phone TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT;
  v_user RECORD;
  v_driver RECORD;
BEGIN
  v_clean := btrim(COALESCE(p_phone, ''));
  IF v_clean = '' THEN
    RETURN jsonb_build_object('exists', false);
  END IF;

  SELECT id, role, roles
    INTO v_user
    FROM public.users
   WHERE phone = v_clean
      OR right(regexp_replace(phone, '\D', '', 'g'), 10) = right(regexp_replace(v_clean, '\D', '', 'g'), 10)
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('exists', false);
  END IF;

  IF v_user.role = 'driver' THEN
    SELECT status, approved
      INTO v_driver
      FROM public.drivers
     WHERE id = v_user.id OR user_id = v_user.id
     LIMIT 1;

    RETURN jsonb_build_object(
      'exists', true,
      'role', v_user.role,
      'driverStatus', COALESCE(v_driver.status, 'draft'),
      'driverApproved', COALESCE(v_driver.approved, false)
    );
  END IF;

  RETURN jsonb_build_object(
    'exists', true,
    'role', v_user.role,
    'driverStatus', null,
    'driverApproved', null
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_phone_registration(TEXT) TO anon, authenticated;
