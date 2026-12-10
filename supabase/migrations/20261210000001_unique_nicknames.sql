-- 닉네임 중복 방지
-- 닉네임은 Supabase Auth 의 user_metadata.nickname 에 저장되지만, 그 값은 이용자가 직접 바꿀 수 있으므로
-- profiles 표에 고유 제약을 두고 auth.users 트리거로 맞춥니다.
--   - 가입(signUp)할 때 / 닉네임을 바꿀 때(updateUser) 이미 쓰는 닉네임이면 DB 가 거부 → 가입·변경 실패
--   - 대소문자·앞뒤 공백만 다른 닉네임도 같은 것으로 봄
--   - 이미 쓴 리뷰의 닉네임은 그대로 (리뷰에 작성 당시 닉네임이 저장됨)

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (length(btrim(nickname)) between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists profiles_nickname_unique_idx on public.profiles (lower(btrim(nickname)));

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;

-- 기존 계정의 닉네임 옮기기 (겹치면 먼저 들어간 것만)
insert into public.profiles (user_id, nickname)
select id, btrim(raw_user_meta_data ->> 'nickname')
from auth.users
where length(btrim(coalesce(raw_user_meta_data ->> 'nickname', ''))) between 1 and 20
order by created_at
on conflict do nothing;

create or replace function public.sync_profile_nickname()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new text := nullif(btrim(new.raw_user_meta_data ->> 'nickname'), '');
  v_old text;
begin
  if v_new is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_old := nullif(btrim(old.raw_user_meta_data ->> 'nickname'), '');
    if v_old is not distinct from v_new then
      return new;
    end if;
  end if;
  begin
    insert into public.profiles (user_id, nickname)
    values (new.id, v_new)
    on conflict (user_id) do update set nickname = excluded.nickname, updated_at = now();
  exception when unique_violation then
    raise exception 'NICKNAME_TAKEN' using errcode = '23505';
  end;
  return new;
end;
$$;

drop trigger if exists sync_profile_nickname on auth.users;
create trigger sync_profile_nickname
  after insert or update of raw_user_meta_data on auth.users
  for each row execute function public.sync_profile_nickname();

-- 가입 화면에서 미리 확인용. 닉네임은 리뷰에 공개되는 값이라 존재 여부를 알려줘도 됨
create or replace function public.nickname_available(p_nickname text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select length(btrim(coalesce(p_nickname, ''))) between 1 and 20
     and not exists (select 1 from public.profiles where lower(btrim(nickname)) = lower(btrim(p_nickname)));
$$;

revoke all on function public.nickname_available(text) from public;
grant execute on function public.nickname_available(text) to anon, authenticated, service_role;
revoke all on function public.sync_profile_nickname() from public, anon, authenticated;
