-- ============================================================================
-- Migration 10: 학교 메일(@dongseo.ac.kr)만 가입 허용
--
-- 앱 화면과 서버 API 는 이미 학교 메일만 받지만, Publishable key 로 Supabase Auth API 를
-- 직접 부르면 다른 메일로도 계정을 만들 수 있습니다. 가입(auth.users INSERT) 자체를 DB 에서 막습니다.
-- 다른 메일로 시도하면 Auth API 는 "Database error saving new user" 를 돌려줍니다.
-- 기존 계정은 건드리지 않습니다.
-- ============================================================================

create or replace function public.enforce_dongseo_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or lower(new.email) not like '%@dongseo.ac.kr' then
    raise exception '학교 메일(@dongseo.ac.kr)만 가입할 수 있습니다.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- 트리거 함수는 API 로 직접 부를 수 없게
revoke execute on function public.enforce_dongseo_email() from public, anon, authenticated;

drop trigger if exists enforce_dongseo_email_on_signup on auth.users;
create trigger enforce_dongseo_email_on_signup
  before insert or update of email on auth.users
  for each row execute function public.enforce_dongseo_email();
