-- 魔術方塊盲解訓練：雲端資料（Supabase 專案 home-shared）
-- 資料表放在 cube_trainer schema，不對 Data API 開放；
-- App 只能透過 public.cube_* 函式存取，每次都要帶同步碼（不用登入）。
-- 同步碼的雜湊另外寫入 cube_trainer.settings，不放在這個檔案。

create schema if not exists cube_trainer;
revoke all on schema cube_trainer from public, anon, authenticated;

create table if not exists cube_trainer.settings (
  id int primary key default 1 check (id = 1),
  sync_code_hash text not null
);

-- 每組字母對一列：記憶字與 FSRS 排程狀態（card 為 App 的 FSRSCard JSON）
create table if not exists cube_trainer.cards (
  key text primary key,
  word text not null,
  card jsonb not null,
  updated_at timestamptz not null default now()
);

-- 每次複習一列；source = 'anki'（從 Anki 匯入的歷史）或 'app'
create table if not exists cube_trainer.reviews (
  id bigint generated always as identity primary key,
  key text not null,
  rating smallint not null check (rating between 1 and 4),
  time_ms int,
  reviewed_at timestamptz not null,
  source text not null default 'app'
);
create index if not exists reviews_key_idx on cube_trainer.reviews (key, reviewed_at);

-- 盲解模擬成績（attempt 為 App 的 SolveAttempt JSON）
create table if not exists cube_trainer.solves (
  id text primary key,
  attempt jsonb not null,
  created_at timestamptz not null default now()
);

alter table cube_trainer.settings enable row level security;
alter table cube_trainer.cards enable row level security;
alter table cube_trainer.reviews enable row level security;
alter table cube_trainer.solves enable row level security;
revoke all on all tables in schema cube_trainer from public, anon, authenticated;

create or replace function cube_trainer.check_code(code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from cube_trainer.settings
    where sync_code_hash = extensions.crypt(code, sync_code_hash)
  ) then
    raise exception 'invalid sync code' using errcode = '28000';
  end if;
end $$;
revoke all on function cube_trainer.check_code(text) from public, anon, authenticated;

create or replace function public.cube_load(code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform cube_trainer.check_code(code);
  return jsonb_build_object(
    'cards', coalesce((select jsonb_agg(card) from cube_trainer.cards), '[]'::jsonb),
    'solves', coalesce((select jsonb_agg(attempt order by created_at) from cube_trainer.solves), '[]'::jsonb)
  );
end $$;

create or replace function public.cube_upsert_cards(code text, cards jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform cube_trainer.check_code(code);
  insert into cube_trainer.cards (key, word, card, updated_at)
  select c->>'id', c->>'word', c, now() from jsonb_array_elements(cards) c
  on conflict (key) do update set word = excluded.word, card = excluded.card, updated_at = now();
end $$;

create or replace function public.cube_add_review(code text, key text, rating int, time_ms int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform cube_trainer.check_code(code);
  insert into cube_trainer.reviews (key, rating, time_ms, reviewed_at, source)
  values (key, rating, time_ms, now(), 'app');
end $$;

create or replace function public.cube_add_solve(code text, attempt jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform cube_trainer.check_code(code);
  insert into cube_trainer.solves (id, attempt) values (attempt->>'id', attempt)
  on conflict (id) do nothing;
end $$;

revoke all on function public.cube_load(text) from public;
revoke all on function public.cube_upsert_cards(text, jsonb) from public;
revoke all on function public.cube_add_review(text, text, int, int) from public;
revoke all on function public.cube_add_solve(text, jsonb) from public;
grant execute on function public.cube_load(text) to anon;
grant execute on function public.cube_upsert_cards(text, jsonb) to anon;
grant execute on function public.cube_add_review(text, text, int, int) to anon;
grant execute on function public.cube_add_solve(text, jsonb) to anon;
