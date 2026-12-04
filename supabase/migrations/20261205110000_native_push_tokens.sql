-- Push registrations from the Google Play / App Store apps.
--
-- The browser/PWA keeps using Web Push (push_subscriptions). The store apps register an FCM
-- token (Android) or an APNs device token (iOS); the send-push edge function delivers to both.
-- Rows are only reachable through the functions below (RLS on, no policies) and go away with
-- the account (delete_my_account deletes them; the user id is not a foreign key elsewhere either).
--
-- Safe to re-run.

begin;

create table if not exists public.native_push_tokens (
  token text primary key,
  user_id text not null,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count int not null default 0
);
create index if not exists native_push_tokens_user_id_idx on public.native_push_tokens (user_id);
alter table public.native_push_tokens enable row level security;

create or replace function public.save_native_push_token(p_token text, p_platform text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
begin
  if v_uid is null then
    raise exception 'Sign in to enable ride alerts.';
  end if;
  if coalesce(p_token, '') = '' or length(p_token) > 4096 or p_platform not in ('android', 'ios') then
    raise exception 'Invalid push token.';
  end if;

  -- A token belongs to one app install; if another account signed in on it, it moves here.
  insert into public.native_push_tokens (token, user_id, platform)
  values (p_token, v_uid, p_platform)
  on conflict (token) do update set
    user_id = excluded.user_id,
    platform = excluded.platform,
    updated_at = now(),
    failure_count = 0;

  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.remove_native_push_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.native_push_tokens where token = p_token and user_id = auth.uid()::text;
  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.save_native_push_token(text, text) from public, anon;
revoke all on function public.remove_native_push_token(text) from public, anon;
grant execute on function public.save_native_push_token(text, text) to authenticated;
grant execute on function public.remove_native_push_token(text) to authenticated;

-- Account deletion also removes app push registrations.
create or replace function public.delete_native_push_tokens_on_user_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.native_push_tokens where user_id = old.id;
  return old;
end;
$$;

drop trigger if exists users_delete_native_push_tokens on public.users;
create trigger users_delete_native_push_tokens
  after delete on public.users
  for each row execute function public.delete_native_push_tokens_on_user_delete();

commit;

notify pgrst, 'reload schema';
