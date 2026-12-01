/**
 * 글빌 주간식단표 동기화 실행 스크립트 (로직은 src/lib/gv-menu-sync.ts 한 곳에만 있음)
 *
 *   GitHub Actions: npm run sync:gv [-- --force]
 *   로컬:          npx tsx --env-file=.env.local scripts/sync-gv-menu.ts [--force]
 *
 * 필요 환경변수: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY
 */
import { syncGvWeeklyMenuToSupabase } from '../src/lib/gv-menu-sync';

const force = process.argv.includes('--force');

syncGvWeeklyMenuToSupabase({ force })
  .then((result) => {
    console.log(`[GV-Sync] ${result.message}`);
  })
  .catch((err) => {
    console.error('[GV-Sync] 실패:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
