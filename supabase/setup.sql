-- Hourbank cloud sync: run once in Supabase → SQL Editor → New query → Run.

create table if not exists public.hourbanks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Only the signed-in owner can read or write their own row.
alter table public.hourbanks enable row level security;

drop policy if exists "Owner can read" on public.hourbanks;
create policy "Owner can read" on public.hourbanks
  for select using (auth.uid() = user_id);

drop policy if exists "Owner can insert" on public.hourbanks;
create policy "Owner can insert" on public.hourbanks
  for insert with check (auth.uid() = user_id);

drop policy if exists "Owner can update" on public.hourbanks;
create policy "Owner can update" on public.hourbanks
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Live updates so other open devices refresh right away.
do $$
begin
  alter publication supabase_realtime add table public.hourbanks;
exception when duplicate_object then null;
end $$;
