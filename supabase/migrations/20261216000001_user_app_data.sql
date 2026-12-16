-- ============================================================================
-- Migration 15: 계정에 저장하는 개인 데이터 (보관함·개인 일정·알림 설정·키워드)
--
-- 로그인한 사용자 한 명당 한 줄. data 는 { bookmarks, schedules, alertSettings, keywords } 형태의 JSON.
-- 기기마다 바뀐 항목만 보내므로 위쪽 키 단위로 합칩니다 (patch_user_app_data).
-- 계정을 지우면 함께 지워집니다 (on delete cascade).
-- 읽기·쓰기 모두 서버(service_role) 전용: anon/authenticated 는 접근 불가.
-- ============================================================================

create table if not exists public.user_app_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 524288),
  updated_at timestamptz not null default now()
);

alter table public.user_app_data enable row level security;
-- 정책 없음 = service_role 만 접근
revoke all on table public.user_app_data from anon, authenticated;

-- 바뀐 항목(키)만 덮어쓰고 나머지는 그대로 둠. 합친 결과를 돌려줌
create or replace function public.patch_user_app_data(p_user_id uuid, p_patch jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  insert into public.user_app_data as u (user_id, data)
  values (p_user_id, p_patch)
  on conflict (user_id) do update
    set data = u.data || excluded.data,
        updated_at = now()
  returning u.data;
$$;

revoke all on function public.patch_user_app_data(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.patch_user_app_data(uuid, jsonb) to service_role;
