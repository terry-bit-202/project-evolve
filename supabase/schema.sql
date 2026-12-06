-- Project Evolve database. Paste all of this into Supabase → SQL Editor → New query → Run.

-- 1. Each person's credits, goals and settings (one row per person).
create table if not exists public.user_data (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  state      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;
drop policy if exists "Read own data"   on public.user_data;
drop policy if exists "Insert own data" on public.user_data;
drop policy if exists "Update own data" on public.user_data;
create policy "Read own data"   on public.user_data for select using (auth.uid() = user_id);
create policy "Insert own data" on public.user_data for insert with check (auth.uid() = user_id);
create policy "Update own data" on public.user_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2. Premium subscriptions. Only the payment webhook (server) writes here;
--    people can read their own row but can never change it.
create table if not exists public.subscriptions (
  user_id                uuid primary key references auth.users(id) on delete cascade,
  paddle_subscription_id text unique,
  paddle_customer_id     text,
  status                 text not null,          -- active, trialing, past_due, paused, canceled
  plan                   text,                   -- monthly or yearly
  current_period_end     timestamptz,
  cancel_at              timestamptz,
  last_event_at          timestamptz,
  updated_at             timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
drop policy if exists "Read own subscription" on public.subscriptions;
create policy "Read own subscription" on public.subscriptions for select using (auth.uid() = user_id);
