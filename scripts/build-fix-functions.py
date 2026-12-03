"""Regenerates fixed versions of live DB functions from supabase/baseline_schema.sql.
Each fix is an exact text replacement that must apply, so a schema drift fails loudly."""
import re, sys
src = open('supabase/baseline_schema.sql', encoding='utf-8').read().replace('\r', '')

def fn(name):
    m = re.search(r'CREATE OR REPLACE FUNCTION public\.%s\(.*?\$function\$\n;' % name, src, re.S)
    if not m: sys.exit('missing function ' + name)
    return m.group(0)

def rep(text, old, new, count=None):
    n = text.count(old)
    if n == 0 or (count is not None and n != count):
        sys.exit('replacement %r found %d times' % (old[:60], n))
    return text.replace(old, new)

AUDIT_COLS = 'id, admin_uid, admin_name_or_email, action, target_uid, details, created_at'
AUDIT_ID = "    'audit_' || replace(gen_random_uuid()::TEXT, '-', ''),\n"

def fix_audit(t):
    n = t.count(AUDIT_COLS)
    t = rep(t, AUDIT_COLS, 'admin_uid, admin_name_or_email, action, target_uid, details, "timestamp"')
    return rep(t, AUDIT_ID, '', n) if n else t

out = []
for name in ['admin_adjust_driver_wallet', 'admin_broadcast_notification',
             'admin_force_cancel_booking', 'admin_set_user_suspension']:
    t = fix_audit(fn(name))
    if 'title, body,' in t:
        t = rep(t, 'title, body,', 'title, message,')
    out.append(t)

t = fn('record_trip_platform_fee')
out.append(rep(t, 'title, body,', 'title, message,', 1))

t = fn('verify_and_settle_platform_fee')
t = rep(t, "WHERE idempotency_key = p_idempotency_key AND status = 'paid';",
        "WHERE left(idempotency_key, length(p_idempotency_key) + 1) = p_idempotency_key || '_' AND status = 'paid';", 1)
t = rep(t, "idempotency_key = COALESCE(NULLIF(trim(p_idempotency_key), ''), p_gateway_payment_id || '_' || v_rec.id),",
        "idempotency_key = COALESCE(NULLIF(trim(p_idempotency_key), ''), p_gateway_payment_id) || '_' || v_rec.id,", 1)
out.append(t)

t = fn('accept_booking')
t = rep(t, """  UPDATE public.bookings
  SET
    status = 'booked',""", """  -- Only approved, active drivers can accept, and never after the pickup time.
  IF NOT EXISTS (
    SELECT 1 FROM public.drivers d
    WHERE d.id = p_driver_id AND d.approved IS TRUE AND d.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Your driver account is not approved to accept rides yet.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = p_driver_id AND COALESCE(u.account_status, 'active') <> 'active'
  ) THEN
    RAISE EXCEPTION 'Your account is suspended. Please contact ActDrive support.';
  END IF;

  IF public.booking_pickup_at(v_booking.date, v_booking.time, v_booking.start_datetime) <= now() THEN
    RAISE EXCEPTION 'This ride has already expired as the scheduled pickup time has passed.';
  END IF;

  UPDATE public.bookings
  SET
    status = 'booked',""", 1)
out.append(t)

open(sys.argv[1], 'w', encoding='utf-8', newline='\n').write('\n\n'.join(out) + '\n')
