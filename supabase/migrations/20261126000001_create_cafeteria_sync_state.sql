-- ============================================================================
-- 글빌 식당 주간식단표 자동 동기화 (src/lib/gv-menu-sync.ts)
-- 1) cafeteria_sync_state: 마지막으로 반영한 식단표 이미지 URL → 같으면 다시 파싱하지 않음
-- 2) cafeteria_menus.is_active: 지난주 메뉴는 삭제하지 않고 숨김 (리뷰·월간 평점 유지)
-- ============================================================================

create table if not exists public.cafeteria_sync_state (
  restaurant text primary key,
  source_url text not null,
  last_image_url text,
  period text,
  last_synced_at timestamptz not null default now()
);

alter table public.cafeteria_sync_state enable row level security;

-- 조회는 공개, 쓰기는 서버(service_role) 전용
grant select on table public.cafeteria_sync_state to anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.cafeteria_sync_state from anon, authenticated;

create policy "cafeteria_sync_state_select_public"
  on public.cafeteria_sync_state
  for select
  to anon, authenticated
  using (true);

-- 처음 한 번은 반드시 파싱하도록 last_image_url 은 비워 둠
insert into public.cafeteria_sync_state (restaurant, source_url)
values ('글빌 식당', 'https://uni.dongseo.ac.kr/dormitory/index.php?pCode=MN5000024')
on conflict (restaurant) do nothing;

alter table public.cafeteria_menus
  add column if not exists is_active boolean not null default true;

create index if not exists cafeteria_menus_restaurant_active_idx
  on public.cafeteria_menus (restaurant, is_active, sort_order);
