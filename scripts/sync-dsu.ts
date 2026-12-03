/**
 * 공지·학사일정 동기화 (학교 사이트 → Supabase). 개발 서버나 배포 없이 바로 실행합니다.
 *
 *   npm run sync:local                 # 공지 + 학사일정
 *   npm run sync:local -- notices      # 공지만
 *   npm run sync:local -- schedules    # 학사일정만
 *
 * 필요: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 * 선택: GEMINI_API_KEY (없으면 AI 요약 없이 원문만 저장)
 * 로컬은 .env.local, GitHub Actions(.github/workflows/sync.yml)는 저장소 Secrets 를 씁니다.
 */
import { loadEnvLocal } from './load-env';

async function main() {
  loadEnvLocal();
  const job = process.argv[2] || 'all';
  if (!['all', 'notices', 'schedules'].includes(job)) {
    throw new Error(`알 수 없는 job: ${job} (all | notices | schedules)`);
  }

  const { getSupabaseAdmin } = await import('../src/lib/supabase-client');
  if (!getSupabaseAdmin()) {
    throw new Error('Supabase URL·Publishable key·Secret key 중 빠진 것이 있어 DB 에 쓸 수 없습니다.');
  }
  const { runNoticeSync } = await import('../src/lib/notice-pipeline');
  const { runScheduleSync } = await import('../src/lib/schedule-sync');

  console.log(`[sync] job=${job}, AI 요약 ${process.env.GEMINI_API_KEY ? '켜짐' : '꺼짐 (GEMINI_API_KEY 없음)'}`);
  const startedAt = Date.now();
  let hasError = false;

  if (job === 'all' || job === 'notices') {
    for (const r of await runNoticeSync()) {
      hasError ||= Boolean(r.error);
      console.log(
        `[공지 ${r.category}] 목록 ${r.scraped} / 저장 ${r.processed} / 건너뜀 ${r.skipped} / 실패 ${r.failed} / 다음으로 미룸 ${r.deferred}${r.error ? ` / 오류: ${r.error}` : ''}`
      );
    }
  }
  if (job === 'all' || job === 'schedules') {
    for (const r of await runScheduleSync()) {
      hasError ||= Boolean(r.error);
      console.log(`[학사일정 ${r.year}] 저장 ${r.saved} / 삭제 ${r.removed}${r.error ? ` / 오류: ${r.error}` : ''}`);
    }
  }

  console.log(`[sync] ${((Date.now() - startedAt) / 1000).toFixed(1)}초 ${hasError ? '— 일부 실패' : '— 완료'}`);
  if (hasError) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[sync] 실패:', err instanceof Error ? err.message : err);
  process.exit(1);
});
