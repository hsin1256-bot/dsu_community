# Supabase 마이그레이션

| 순서 | 파일 | 내용 |
|---|---|---|
| 01 | `20261123000001_create_cafeteria_schema.sql` | 학식 메뉴·리뷰 테이블 |
| 02 | `20261123000002_seed_cafeteria_menus_and_reviews.sql` | 3개 식당 메뉴 181개 (가짜 리뷰 시드는 제거) |
| 03 | `20261123000003_add_user_id_to_meal_reviews.sql` | 리뷰 작성자 `user_id` |
| 04 | `20261123000004_harden_reviews_rls_and_reports.sql` | 신고 테이블, 본인 글 수정/삭제 RLS |
| 05 | `20261123000005_create_review_photos_storage.sql` | 리뷰 사진 버킷 |
| 06 | `20261124000001_create_notices_and_schedules.sql` | 공지·학사일정 (읽기 전용 공개) |
| 07 | `20261124000002_server_only_review_writes.sql` | 리뷰·신고·사진 생성은 서버(service_role) 전용 |
| 08 | `20261124000003_create_feedback.sql` | 문의 및 피드백 (서버 전용 쓰기) |
| 09 | `20261126000001_create_cafeteria_sync_state.sql` | 글빌 식단표 동기화 상태, `cafeteria_menus.is_active` |
| 10 | `20261203000001_restrict_signup_to_dongseo.sql` | 학교 메일(@dongseo.ac.kr)만 가입 허용 (`auth.users` 트리거) |
| 11 | `20261203000002_create_push_subscriptions.sql` | 휴대폰 푸시 알림 구독 (서버 전용) |
| 12 | `20261207000001_create_rate_limits.sql` | 요청 횟수 제한 (서버 전용 `rate_limit_hit()`, 기록은 하루 뒤 삭제) |
| 13 | `20261210000001_unique_nicknames.sql` | 닉네임 중복 방지 (`profiles` 고유 제약 + `auth.users` 트리거, `nickname_available()`) |
| 14 | `20261210000002_admin_sync_runs_usage.sql` | 관리자 대시보드: 동기화 실행 기록 `sync_runs`, 기능 이용 집계 `usage_daily` + `track_usage()` (서버 전용) |

## 권한 원칙
- **anon / authenticated**: 모든 테이블 읽기만. 직접 INSERT 불가.
- **authenticated**: 본인 리뷰의 `rating`, `comment` 수정과 삭제만 (RLS `auth.uid() = user_id`).
- **service_role (서버 API, /api/sync)**: 리뷰·신고·사진 생성, 공지·학사일정 저장, 요청 횟수 제한.
- 요청 횟수 제한은 마이그레이션 12 적용 전에는 서버 메모리로 셉니다 (서버가 여러 대면 대략적인 제한). 배포 전에 적용하세요.

## 팀 공용 프로젝트(lgphijmhyenycysmtjre) 적용 기록 — 2026-11-24
- 초기 임시 테이블(테스트 데이터만 존재)은 삭제하지 않고 `legacy` 스키마로 이동 (API 비노출).
  필요 없으면 `drop schema legacy cascade;`
- 01~07 을 적용했고, 04·07 의 `drop policy` 는 확인 절차 때문에
  같은 효과의 `alter policy ... using (false) / with check (false)` 로 적용했습니다.
  (정책 이름이 남아 있지만 항상 거부합니다)

## 적용 기록 — 2026-12-01
- 09 `20261126000001_create_cafeteria_sync_state.sql` 적용 (테이블·컬럼 추가만, 기존 데이터 변경 없음).
  기존 메뉴 181개는 모두 `is_active = true`.

## 로그인 (학교 메일 + 비밀번호) 설정 — 대시보드에서 직접
- 회원가입: `signUp(메일, 비밀번호, 닉네임)` → 메일로 온 코드 `verifyOtp(type: 'signup')` (처음 한 번만)
- 로그인: `signInWithPassword(메일, 비밀번호)`
- 비밀번호 찾기·변경: `resetPasswordForEmail` → 코드 `verifyOtp(type: 'recovery')` → `updateUser({ password })`

대시보드에서 아래를 맞춰야 동작합니다.
1. **Authentication → Sign In / Providers → Email**: Email provider 켜기, `Confirm email` 켜기.
   `Minimum password length` 8, `Password requirements` "Letters and digits" 권장 (앱도 같은 규칙으로 검사).
2. **Authentication → Emails → Templates**: `Confirm signup` 과 `Reset Password` 템플릿 본문에 `{{ .Token }}` (인증 코드)을 넣기.
   기본 템플릿은 링크만 있어서 코드가 메일에 나오지 않습니다. 예: `<p>인증 코드: <strong>{{ .Token }}</strong></p>`
3. **Authentication → Emails → SMTP Settings**: 학교 메일로 보내려면 외부 SMTP(예: Gmail 앱 비밀번호, Resend) 연결이 필요합니다.
   Supabase 기본 발송은 프로젝트 팀원 주소에만, 시간당 아주 적은 수만 보냅니다.
4. 마이그레이션 10 적용 (SQL Editor 에 파일 내용 붙여 넣고 실행).

## 휴대폰 푸시 알림 켜기 (배포 후)
푸시는 HTTPS 주소로 배포된 앱에서만 동작합니다. 아이폰은 홈 화면에 추가한 앱에서만 받을 수 있습니다 (iOS 16.4 이상).
1. 마이그레이션 11 적용 (SQL Editor).
2. VAPID 키 한 쌍 만들기: `npx web-push generate-vapid-keys`
3. 키 넣기
   - 배포 환경(Vercel 등): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`(`mailto:운영팀메일`)
   - GitHub 저장소 Secrets: 같은 세 개 (동기화 워크플로가 발송)
   - 개인 키(`VAPID_PRIVATE_KEY`)는 채팅·코드에 붙여 넣지 마세요. 키를 바꾸면 기존 구독은 모두 다시 켜야 합니다.
4. 앱 → 마이 → 알림 설정 → "휴대폰 푸시 알림" 켜기
5. Actions → Sync DSU data → Run workflow → `dday-push` 로 시험 발송

키가 없으면 앱에는 "준비 중"으로 보이고, 동기화는 푸시만 건너뜁니다.

## 관리자 대시보드 (/admin)
- 관리자: 서버 환경변수 `ADMIN_EMAILS` (쉼표로 구분, 예: `00000000@dongseo.ac.kr`) 에 있는 학교 메일로 로그인한 계정.
  배포 환경(Vercel 등)과 로컬 `.env.local` 에 넣습니다. GitHub Secrets 에는 필요 없습니다.
- 보는 것: 동기화(크롤링) 마지막 실행·다음 예정·최근 기록, 공지 수·AI 요약 상태·보관 기간, 신고 처리(문제없음/리뷰 삭제), 기능별 이용 횟수(7일/30일), 최근 문의.
- 마이그레이션 14 적용 전에는 실행 기록·이용 집계가 비어 있고 나머지는 보입니다.
- 공지는 게시일 기준 6개월만 보관합니다 (`src/lib/retention.ts`). 공지 크롤링 때마다 지난 공지를 지웁니다.
