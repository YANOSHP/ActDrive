-- In-app account deletion (required by Google Play and Apple App Store).
--
-- The app removes the user's own uploaded files through the Storage API first (storage rows
-- can't be deleted from SQL), then calls delete_my_account(), which:
--   * refuses while the user has an upcoming or ongoing ride (complete or cancel it first);
--   * withdraws the owner's open, unassigned ride requests;
--   * deletes the profile, driver record, notifications, push registrations, live location,
--     the owner's private pickup/drop addresses and phone, and the sign-in account itself;
--   * keeps past bookings and money records (wallet, platform fees) for accounting, with the
--     person's name and phone replaced by "Deleted user".
--
-- Safe to re-run.

begin;

create or replace function public.delete_my_account()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid text := auth.uid()::text;
  v_active int;
  v_role text;
begin
  if v_uid is null then
    raise exception 'Please sign in again to delete your account.' using errcode = '42501';
  end if;

  select count(*) into v_active
  from public.bookings
  where (owner_id = v_uid or driver_id = v_uid)
    and status in ('booked', 'confirmed', 'driver_arrived', 'start_pending', 'started',
                   'complete_pending', 'cancel_requested');
  if v_active > 0 then
    return jsonb_build_object('success', false, 'activeRides', v_active,
      'error', format('You have %s upcoming or ongoing ride(s). Complete or cancel them before deleting your account.', v_active));
  end if;

  select role into v_role from public.users where id = v_uid;

  -- Open requests nobody has accepted yet are withdrawn.
  update public.bookings
  set status = 'cancelled', cancelled_by = 'owner', cancelled_by_id = v_uid, cancelled_at = now(),
      cancel_reason = 'Owner deleted their account', updated_at = now()
  where owner_id = v_uid and status in ('open', 'expired');

  -- Past rides stay for accounting, without the person's contact details.
  delete from public.bookings_private where booking_id in (select id from public.bookings where owner_id = v_uid);
  update public.bookings set owner_name = 'Deleted user' where owner_id = v_uid;
  update public.bookings set driver_name = 'Deleted user', driver_phone = null where driver_id = v_uid;
  update public.support_tickets set user_name = 'Deleted user', user_phone = '' where user_id = v_uid;

  delete from public.notifications where user_id = v_uid;
  delete from public.notification_dispatches where user_id = v_uid;
  delete from public.push_subscriptions where user_id = v_uid;
  delete from public.driver_locations where driver_id = v_uid;
  delete from public.drivers where id = v_uid;
  delete from public.users where id = v_uid;

  insert into public.audit_logs (admin_uid, admin_name_or_email, action, target_uid, details, "timestamp")
  values (v_uid, 'self', 'ACCOUNT_DELETED', v_uid, jsonb_build_object('role', coalesce(v_role, '')), now());

  -- The sign-in account (phone number) itself.
  delete from auth.users where id = auth.uid();

  return jsonb_build_object('success', true);
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated, service_role;

commit;
