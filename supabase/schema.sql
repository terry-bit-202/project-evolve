-- Project Evolve database. Paste all of this into Supabase → SQL Editor → New query → Run.
-- Safe to run again at any time: it never deletes anyone's data, it only (re)applies the rules.

-- 1. Each person's credits, goals and settings (one row per person).
create table if not exists public.user_data (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  state      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;

-- Only logged-in people, and only their own row.
drop policy if exists "Read own data"   on public.user_data;
drop policy if exists "Insert own data" on public.user_data;
drop policy if exists "Update own data" on public.user_data;
create policy "Read own data"   on public.user_data for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own data" on public.user_data for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own data" on public.user_data for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Nobody can delete rows directly; a row disappears only when its account is deleted.

-- Logged-out visitors get no access at all; logged-in people can read, add and change (never delete or empty) their row.
revoke all on table public.user_data from anon;
revoke delete, truncate, references, trigger on table public.user_data from authenticated;

-- Keep each person's data a normal object and under 256 KB (stops someone filling the database).
alter table public.user_data drop constraint if exists user_data_state_ok;
alter table public.user_data add constraint user_data_state_ok
  check (jsonb_typeof(state) = 'object' and pg_column_size(state) <= 262144);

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
create policy "Read own subscription" on public.subscriptions for select to authenticated using ((select auth.uid()) = user_id);
revoke all on table public.subscriptions from anon;
revoke insert, update, delete, truncate, references, trigger on table public.subscriptions from authenticated;

-- 3. The Free plan limit, checked by the database (not only by the app), so it cannot be skipped.
--    Free accounts can store at most 2 credits. No limit for Premium (active, trialing or past_due)
--    or during the free trial (the first 15 days after sign-up, counted by the server's clock).
--    People who drop back to Free keep the credits they already have; they just cannot add more.
--    If you change freeCreditLimit or trialDays in config.js, change the numbers below too.
--    It runs with the database owner's rights only to read the sign-up date in auth.users.
create or replace function public.enforce_free_credit_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  free_limit constant int := 2;
  trial_days constant int := 15;
  new_count int := case when jsonb_typeof(new.state -> 'items') = 'array' then jsonb_array_length(new.state -> 'items') else 0 end;
  old_count int := 0;
begin
  if tg_op = 'UPDATE' and jsonb_typeof(old.state -> 'items') = 'array' then
    old_count := jsonb_array_length(old.state -> 'items');
  end if;
  if new_count <= free_limit or new_count <= old_count then
    return new;
  end if;
  if exists (select 1 from public.subscriptions s
             where s.user_id = new.user_id and s.status in ('active', 'trialing', 'past_due')) then
    return new;
  end if;
  if exists (select 1 from auth.users u
             where u.id = new.user_id and u.created_at > now() - make_interval(days => trial_days)) then
    return new;
  end if;
  raise exception 'The Free plan can track up to % credits. Upgrade to Premium to add more.', free_limit
    using errcode = 'P0001';
end;
$$;

-- Only the database itself runs this check; nobody can call it directly.
revoke execute on function public.enforce_free_credit_limit() from public, anon, authenticated;

drop trigger if exists user_data_free_limit on public.user_data;
create trigger user_data_free_limit
  before insert or update on public.user_data
  for each row execute function public.enforce_free_credit_limit();
