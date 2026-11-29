-- ==============================================================================
-- ELECTRONOVA SmartPower S4 - Production Row Level Security (RLS) Migration
-- File: supabase/rls_security.sql
--
-- Idempotent migration that:
--   1. Ensures `public.user_profiles` and `public.devices` tables & unique
--      constraints exist (preserving `device_id` uniqueness for 23505 anti-duplicate-claim).
--   2. Revokes unauthenticated (`anon`) table privileges and grants strict
--      table privileges to `authenticated` users.
--   3. Enables Row Level Security (RLS) on both tables.
--   4. Drops any legacy or overly permissive policies if they exist.
--   5. Enforces strict `auth.uid()` ownership policies on `public.user_profiles`
--      (`google_user_id`) and `public.devices` (`owner_user_id`).
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- 1. Ensure Tables & Indexes Exist (Idempotent)
-- ------------------------------------------------------------------------------

create table if not exists public.user_profiles (
  google_user_id text primary key,
  email text not null default '',
  full_name text not null default '',
  avatar_url text,
  settings_snapshot jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_profiles_updated_at
  on public.user_profiles (updated_at desc);

create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  device_id text not null unique,
  owner_user_id text not null,
  name text default '',
  firmware_version text default 'v1.0.0',
  claimed_at timestamptz not null default now()
);

create unique index if not exists idx_devices_device_id_unique
  on public.devices (device_id);

create index if not exists idx_devices_owner_user_id
  on public.devices (owner_user_id);

-- ------------------------------------------------------------------------------
-- 2. Tighten Schema & Table Grants (Defense-in-Depth)
-- ------------------------------------------------------------------------------

grant usage on schema public to authenticated;

revoke all on table public.user_profiles from anon;
grant select, insert, update on table public.user_profiles to authenticated;

revoke all on table public.devices from anon;
grant select, insert, update, delete on table public.devices to authenticated;

-- ------------------------------------------------------------------------------
-- 3. Enable Row Level Security (RLS)
-- ------------------------------------------------------------------------------

alter table public.user_profiles enable row level security;
alter table public.devices enable row level security;

-- ------------------------------------------------------------------------------
-- 4. Drop Legacy / Permissive Policies (Idempotent)
-- ------------------------------------------------------------------------------

drop policy if exists "Enable all access for all users" on public.user_profiles;
drop policy if exists "Allow public access" on public.user_profiles;
drop policy if exists "Allow anon access" on public.user_profiles;
drop policy if exists "Public profiles access" on public.user_profiles;
drop policy if exists "Users can view own profile" on public.user_profiles;
drop policy if exists "Users can insert own profile" on public.user_profiles;
drop policy if exists "Users can update own profile" on public.user_profiles;
drop policy if exists "user_profiles_select_own" on public.user_profiles;
drop policy if exists "user_profiles_insert_own" on public.user_profiles;
drop policy if exists "user_profiles_update_own" on public.user_profiles;
drop policy if exists "user_profiles_delete_own" on public.user_profiles;

drop policy if exists "Enable all access for all users" on public.devices;
drop policy if exists "Allow public access" on public.devices;
drop policy if exists "Allow anon access" on public.devices;
drop policy if exists "Public devices access" on public.devices;
drop policy if exists "Users can view own devices" on public.devices;
drop policy if exists "Users can claim own devices" on public.devices;
drop policy if exists "Users can update own devices" on public.devices;
drop policy if exists "Users can unclaim own devices" on public.devices;
drop policy if exists "devices_select_own" on public.devices;
drop policy if exists "devices_insert_own" on public.devices;
drop policy if exists "devices_update_own" on public.devices;
drop policy if exists "devices_delete_own" on public.devices;

-- ------------------------------------------------------------------------------
-- 5. Strict `auth.uid()` Policies for `public.user_profiles`
--    (Matches `google_user_id` column against `auth.uid()::text`)
-- ------------------------------------------------------------------------------

create policy "user_profiles_select_own"
  on public.user_profiles
  for select
  to authenticated
  using (auth.uid()::text = google_user_id::text);

create policy "user_profiles_insert_own"
  on public.user_profiles
  for insert
  to authenticated
  with check (auth.uid()::text = google_user_id::text);

create policy "user_profiles_update_own"
  on public.user_profiles
  for update
  to authenticated
  using (auth.uid()::text = google_user_id::text)
  with check (auth.uid()::text = google_user_id::text);

-- ------------------------------------------------------------------------------
-- 6. Strict `auth.uid()` Policies for `public.devices`
--    (Matches `owner_user_id` column against `auth.uid()::text`;
--     PostgreSQL unique constraint on `device_id` remains active across all rows
--     so duplicate claims still trigger error code 23505)
-- ------------------------------------------------------------------------------

create policy "devices_select_own"
  on public.devices
  for select
  to authenticated
  using (auth.uid()::text = owner_user_id::text);

create policy "devices_insert_own"
  on public.devices
  for insert
  to authenticated
  with check (auth.uid()::text = owner_user_id::text);

create policy "devices_update_own"
  on public.devices
  for update
  to authenticated
  using (auth.uid()::text = owner_user_id::text)
  with check (auth.uid()::text = owner_user_id::text);

create policy "devices_delete_own"
  on public.devices
  for delete
  to authenticated
  using (auth.uid()::text = owner_user_id::text);

commit;
