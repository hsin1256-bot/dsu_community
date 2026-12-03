-- ============================================================================
-- Migration 11: 휴대폰 푸시 알림 구독
--
-- 기기(브라우저)마다 한 줄. endpoint 는 브라우저 푸시 서비스가 발급한 추측할 수 없는 주소입니다.
-- prefs 는 기기의 알림 설정 중 서버가 알아야 하는 부분(키워드, D-Day 조건)입니다.
-- 로그인과 상관없이 구독할 수 있습니다.
-- 읽기·쓰기 모두 서버(service_role) 전용: anon/authenticated 는 접근 불가.
-- ============================================================================

create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  prefs jsonb not null default '{}'::jsonb,
  fail_count int not null default 0,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
-- 정책 없음 = service_role 만 접근
revoke all on table public.push_subscriptions from anon, authenticated;
