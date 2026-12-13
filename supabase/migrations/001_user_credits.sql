-- SouqSpy Hybrid Credit Wallet Schema (Supabase Postgres)
-- Supports fractional fair credits (0.5 / 1 / 2) and plan allocations (100 / 300 / 1000).

create table if not exists public.user_credit_wallets (
  uid text primary key,
  gmail text not null,
  ai_credits numeric(10, 2) not null default 0 check (ai_credits >= 0),
  ai_unlimited boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_deduction_logs (
  id bigint generated always as identity primary key,
  uid text not null,
  gmail text not null,
  feature text not null,
  credits_before numeric(10, 2) not null,
  credits_after numeric(10, 2) not null,
  created_at timestamptz not null default now()
);

alter table public.user_credit_wallets enable row level security;
alter table public.credit_deduction_logs enable row level security;

create or replace function public.deduct_user_credit(
  p_uid text,
  p_gmail text,
  p_feature text,
  p_seed_credits numeric default 0,
  p_amount numeric default 1
)
returns table (
  deducted boolean,
  remaining_credits numeric,
  reason text
)
language plpgsql
security definer
as $$
declare
  v_credits numeric(10, 2);
  v_unlimited boolean;
  v_deduct numeric(10, 2);
  v_next numeric(10, 2);
begin
  v_deduct := round(greatest(0, coalesce(p_amount, 1))::numeric, 2);

  insert into public.user_credit_wallets (uid, gmail, ai_credits, ai_unlimited)
  values (p_uid, lower(p_gmail), round(greatest(0, coalesce(p_seed_credits, 0))::numeric, 2), false)
  on conflict (uid) do nothing;

  select ai_credits, ai_unlimited
  into v_credits, v_unlimited
  from public.user_credit_wallets
  where uid = p_uid
  for update;

  if v_unlimited then
    return query select false, v_credits, 'unlimited_exempt'::text;
    return;
  end if;

  if v_deduct <= 0 then
    return query select false, v_credits, 'zero_cost'::text;
    return;
  end if;

  if v_credits <= 0 or v_credits < v_deduct then
    return query select false, v_credits, 'insufficient_credits'::text;
    return;
  end if;

  v_next := round(greatest(0, v_credits - v_deduct)::numeric, 2);

  update public.user_credit_wallets
  set ai_credits = v_next,
      updated_at = now()
  where uid = p_uid;

  insert into public.credit_deduction_logs (uid, gmail, feature, credits_before, credits_after)
  values (p_uid, lower(p_gmail), p_feature, v_credits, v_next);

  return query select true, v_next, 'ok'::text;
end;
$$;
