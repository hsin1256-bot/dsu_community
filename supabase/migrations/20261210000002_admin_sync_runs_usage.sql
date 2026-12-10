-- 관리자 대시보드용 기록 (서버 전용: service_role 만 읽고 씀)
--   sync_runs   : 동기화(크롤링) 실행 기록 — 언제, 얼마나 걸렸고, 무엇을 저장했고, 실패했는지
--   usage_daily : 기능별 하루 이용 횟수 — 날짜·기능 이름·횟수만 (누가 썼는지는 남기지 않음)

create table if not exists public.sync_runs (
  id bigint generated always as identity primary key,
  job text not null check (length(job) between 1 and 40),
  source text not null default 'actions' check (source in ('actions', 'api', 'local')),
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  ok boolean not null,
  summary jsonb not null default '{}'::jsonb,
  error text check (error is null or length(error) <= 2000)
);
create index if not exists sync_runs_job_started_idx on public.sync_runs (job, started_at desc);
create index if not exists sync_runs_started_idx on public.sync_runs (started_at desc);

alter table public.sync_runs enable row level security;
revoke all on table public.sync_runs from anon, authenticated;

create table if not exists public.usage_daily (
  day date not null,
  feature text not null check (feature ~ '^[a-z_]{1,40}$'),
  count integer not null default 0 check (count >= 0),
  primary key (day, feature)
);

alter table public.usage_daily enable row level security;
revoke all on table public.usage_daily from anon, authenticated;

-- 하루(KST) 단위로 1 더하기. 180일 지난 집계는 가끔 정리
create or replace function public.track_usage(p_feature text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_feature is null or p_feature !~ '^[a-z_]{1,40}$' then
    raise exception 'invalid feature';
  end if;
  insert into public.usage_daily (day, feature, count)
  values ((now() at time zone 'Asia/Seoul')::date, p_feature, 1)
  on conflict (day, feature) do update set count = public.usage_daily.count + 1;
  if random() < 0.005 then
    delete from public.usage_daily where day < (now() at time zone 'Asia/Seoul')::date - 180;
    delete from public.sync_runs where started_at < now() - interval '90 days';
  end if;
end;
$$;

revoke all on function public.track_usage(text) from public, anon, authenticated;
grant execute on function public.track_usage(text) to service_role;
