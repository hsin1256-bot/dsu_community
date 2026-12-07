-- 요청 횟수 제한 (서버 여러 대가 같은 숫자를 보도록 DB 에서 셈)
-- 서버 API 만 service_role 로 rate_limit_hit() 를 부릅니다. 이용자(anon/authenticated)는 접근 불가.
-- key 에는 IP·사용자 ID 를 그대로 넣지 않고 서버에서 HMAC 으로 가린 값을 넣습니다.
-- 기록은 하루가 지나면 지워집니다 (제한 시간 창은 하루보다 짧아야 함).

create table if not exists public.rate_limit_hits (
  key text not null,
  hit_at timestamptz not null default now()
);
create index if not exists rate_limit_hits_key_hit_at_idx on public.rate_limit_hits (key, hit_at);

alter table public.rate_limit_hits enable row level security;
revoke all on table public.rate_limit_hits from anon, authenticated;

create or replace function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_since timestamptz := now() - make_interval(secs => p_window_seconds);
  v_count integer;
  v_oldest timestamptz;
begin
  if p_key is null or length(p_key) > 200 or p_limit < 1 or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid rate limit arguments';
  end if;

  -- 같은 key 의 동시 요청은 한 줄로 세움 (한도를 동시에 넘기지 않도록)
  perform pg_advisory_xact_lock(hashtext(p_key));

  delete from public.rate_limit_hits where key = p_key and hit_at < v_since;
  select count(*), min(hit_at) into v_count, v_oldest from public.rate_limit_hits where key = p_key;

  if v_count >= p_limit then
    return query select false, greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::integer);
    return;
  end if;

  insert into public.rate_limit_hits (key) values (p_key);

  -- 가끔 하루 지난 기록 전체 정리
  if random() < 0.02 then
    delete from public.rate_limit_hits where hit_at < now() - interval '1 day';
  end if;

  return query select true, 0;
end;
$$;

revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
