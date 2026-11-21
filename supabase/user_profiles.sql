-- ==============================================================================
-- ELECTRONOVA SmartPower - Supabase Per-Account Cloud Persistence Schema
-- Run in your Supabase SQL Editor to provision the `user_profiles` table.
-- ==============================================================================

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

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.user_profiles to anon, authenticated;

-- Optional: Enable Row Level Security (configure policies matching your JWT/auth setup)
-- alter table public.user_profiles enable row level security;
