-- SouqSpy Migration 002: Upgrade credit wallet & deduction RPC to support fractional fair credits (0.5, 1, 2)
-- Safe to run on top of 001_user_credits.sql in Supabase SQL Editor.

alter table public.user_credit_wallets
  alter column ai_credits type numeric(10, 2) using ai_credits::numeric(10, 2);

alter table public.credit_deduction_logs
  alter column credits_before type numeric(10, 2) using credits_before::numeric(10, 2),
  alter column credits_after type numeric(10, 2) using credits_after::numeric(10, 2);

drop function if exists public.deduct_user_credit(text, text, text, integer);
drop function if exists public.deduct_user_credit(text, text, text, numeric, numeric);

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
