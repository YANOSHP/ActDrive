"""Builds the patched versions of existing database functions for the access-control migration.

    python -I scripts/build-access-functions.py <defs.json> <out.sql>

<defs.json> maps function name -> pg_get_functiondef() text, exported read-only from the dev
project. Every patch must apply exactly once, or the script stops, so a schema drift cannot
silently produce a half-patched function.
"""
import json
import re
import sys

defs = {k: v.replace('\r\n', '\n') for k, v in json.load(open(sys.argv[1], encoding='utf-8')).items()}
out = []


def once(src, old, new, name):
    n = src.count(old)
    if n != 1:
        raise SystemExit(f'{name}: expected 1 match for {old[:60]!r}, found {n}')
    return src.replace(old, new)


def after_begin(src, code, name):
    """Insert code right after the function body's top-level BEGIN."""
    m = re.search(r'\nBEGIN\n', src)
    if not m:
        raise SystemExit(f'{name}: no top-level BEGIN')
    return src[: m.end()] + code + src[m.end():]


ADMIN_GUARD = """  -- Only a signed-in admin may run this; the acting admin is the caller, never a parameter.
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an ActDrive admin can do this.' USING ERRCODE = '42501';
  END IF;
  p_admin_uid := auth.uid()::text;
  p_admin_name := COALESCE((SELECT NULLIF(name, '') FROM public.users WHERE id = auth.uid()::text), p_admin_name, 'Admin');
"""

SELF_OR_ADMIN = """  -- Signed-in users may only act on their own wallet; admins and server jobs on any.
  IF COALESCE(auth.role(), '') IN ('anon', 'authenticated')
     AND p_driver_id IS DISTINCT FROM auth.uid()::text
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'You can only view or change your own wallet.' USING ERRCODE = '42501';
  END IF;
"""

for name in ['admin_adjust_driver_wallet', 'admin_broadcast_notification',
             'admin_force_cancel_booking', 'admin_set_user_suspension']:
    out.append(after_begin(defs[name], ADMIN_GUARD, name))

for name in ['check_driver_platform_fee_clearance', 'recompute_driver_wallet',
             'record_failed_platform_fee_payment']:
    out.append(after_begin(defs[name], SELF_OR_ADMIN, name))

# accept_booking: the driver is whoever is signed in; name/phone come from their profile;
# unpaid platform fees block acceptance on the server, not just in the app.
src = defs['accept_booking']
src = once(src, 'v_caller TEXT := COALESCE(auth.uid()::TEXT, p_driver_id);',
           'v_caller TEXT := auth.uid()::TEXT;\n  v_due NUMERIC;', 'accept_booking')
src = after_begin(src, """  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Please sign in again to accept rides.' USING ERRCODE = '42501';
  END IF;
  p_driver_id := v_caller;
  IF EXISTS (SELECT 1 FROM public.bookings WHERE id = p_booking_id AND owner_id = v_caller) THEN
    RAISE EXCEPTION 'You can''t accept your own booking.';
  END IF;
  p_driver_name := COALESCE((SELECT NULLIF(name, '') FROM public.users WHERE id = v_caller), p_driver_name);
  p_driver_phone := COALESCE((SELECT NULLIF(phone, '') FROM public.users WHERE id = v_caller), p_driver_phone);

  SELECT COALESCE(SUM(amount), 0) INTO v_due
  FROM public.platform_fee_payments
  WHERE driver_id = v_caller AND status IN ('pending', 'failed');
  IF v_due > 0 THEN
    RAISE EXCEPTION 'Outstanding platform fee of ₹% must be paid before accepting your next ride.', v_due;
  END IF;

""", 'accept_booking')
out.append(src)

# Cancellation RPCs: never trust a client-supplied actor id.
for name in ['decide_cancellation', 'request_driver_cancellation']:
    src = once(defs[name], 'COALESCE(auth.uid()::TEXT, p_actor_id)', 'auth.uid()::TEXT', name)
    if name == 'request_driver_cancellation':
        # Pickup times are local IST text; the old cast read them as UTC (5h30m off).
        m = re.search(r'  BEGIN\n    v_pickup_time := \(v_booking\.date.*?\n  END;\n', src, re.S)
        if not m:
            raise SystemExit('request_driver_cancellation: pickup-time block not found')
        src = src[: m.start()] + (
            "  v_pickup_time := COALESCE(\n"
            "    public.booking_pickup_at(v_booking.date, v_booking.time, v_booking.start_datetime),\n"
            "    v_now + interval '3 hours');\n"
        ) + src[m.end():]
    out.append(src)

with open(sys.argv[2], 'w', encoding='utf-8', newline='\n') as f:
    f.write('\n;\n\n'.join(s.rstrip().rstrip(';') for s in out) + '\n;\n')
print(f'wrote {len(out)} functions to {sys.argv[2]}')
