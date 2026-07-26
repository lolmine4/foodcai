alter table public.food_entries
  add column if not exists analysis_json jsonb;

notify pgrst, 'reload schema';
