/**
 * 글빌 주간식단표 동기화 실행 스크립트 (로직은 src/lib/gv-menu-sync.ts 한 곳에만 있음)
 *
 *   npm run sync:gv              # 새 식단표가 있을 때만 반영
 *   npm run sync:gv -- --force   # 강제로 다시 반영
 * 로컬은 .env.local, GitHub Actions 는 저장소 Secrets 를 씁니다.
 *
 * 필요 환경변수: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY
 */
import { loadEnvLocal } from './load-env';

async function main() {
  loadEnvLocal();
  const { syncGvWeeklyMenuToSupabase } = await import('../src/lib/gv-menu-sync');
  const result = await syncGvWeeklyMenuToSupabase({ force: process.argv.includes('--force') });
  console.log(`[GV-Sync] ${result.message}`);
}

main()
  .catch((err) => {
    console.error('[GV-Sync] 실패:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
