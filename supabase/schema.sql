create extension if not exists pgcrypto;

create table if not exists public.food_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  name text not null,
  meal_type text not null check (meal_type in ('breakfast','lunch','dinner','snack')),
  weight numeric not null default 0,
  calories numeric not null default 0,
  protein numeric not null default 0,
  fat numeric not null default 0,
  carbs numeric not null default 0,
  photo text,
  ai_status text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.weight_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  weight numeric not null,
  comment text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.nutrition_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  calorie_goal numeric not null default 2000,
  protein_goal numeric not null default 160,
  fat_goal numeric not null default 70,
  carbs_goal numeric not null default 220,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default '',
  model text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists food_entries_user_date_idx on public.food_entries(user_id, entry_date desc);
create index if not exists weight_entries_user_date_idx on public.weight_entries(user_id, entry_date desc);

-- AI keys are kept server-side in the application database, never in Supabase/frontend.
alter table public.ai_settings drop column if exists api_key;

alter table public.food_entries enable row level security;
alter table public.weight_entries enable row level security;
alter table public.nutrition_settings enable row level security;
alter table public.ai_settings enable row level security;

drop policy if exists "Users manage own food" on public.food_entries;
create policy "Users manage own food" on public.food_entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own weight" on public.weight_entries;
create policy "Users manage own weight" on public.weight_entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own settings" on public.nutrition_settings;
create policy "Users manage own settings" on public.nutrition_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own AI settings" on public.ai_settings;
create policy "Users manage own AI settings" on public.ai_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);




