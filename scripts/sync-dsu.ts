/**
 * 공지·학사일정 동기화 (학교 사이트 → Supabase). 개발 서버나 배포 없이 바로 실행합니다.
 *
 *   npm run sync:local                 # 공지 + 학사일정
 *   npm run sync:local -- notices      # 공지만
 *   npm run sync:local -- schedules    # 학사일정만
 *   npm run sync:local -- dday-push    # 오늘 D-Day 학사일정 푸시 알림 (매일 아침)
 *   npm run sync:local -- summaries    # 요약이 밀린 공지만 한꺼번에 요약 (기본 40건, SUMMARY_LIMIT 로 조절, 최대 60)
 *
 * 공지 동기화 뒤에는 키워드에 맞는 새 공지를 푸시로 보냅니다 (VAPID 키가 없으면 건너뜀).
 *
 * 필요: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 * 선택: GEMINI_API_KEY (없으면 AI 요약 없이 원문만 저장)
 * 로컬은 .env.local, GitHub Actions(.github/workflows/sync.yml)는 저장소 Secrets 를 씁니다.
 */
import { loadEnvLocal } from './load-env';

async function main() {
  loadEnvLocal();
  const job = process.argv[2] || 'all';
  if (!['all', 'notices', 'schedules', 'dday-push', 'summaries'].includes(job)) {
    throw new Error(`알 수 없는 job: ${job} (all | notices | schedules | dday-push | summaries)`);
  }

  const { getSupabaseAdmin } = await import('../src/lib/supabase-client');
  if (!getSupabaseAdmin()) {
    throw new Error('Supabase URL·Publishable key·Secret key 중 빠진 것이 있어 DB 에 쓸 수 없습니다.');
  }
  const { runNoticeSync, summarizeNoticeBacklog, createAiBudget } = await import('../src/lib/notice-pipeline');
  const { runScheduleSync } = await import('../src/lib/schedule-sync');
  const { sendKeywordNoticePushes, sendDdayPushes } = await import('../src/lib/push-sender');
  const { recordSyncRun, deleteExpiredNotices } = await import('../src/lib/db/admin');
  const source = process.env.GITHUB_ACTIONS ? 'actions' : 'local';
  /** 관리자 대시보드용 실행 기록 (기록 실패는 무시) */
  const record = (job: 'notices' | 'schedules' | 'dday-push' | 'summaries', started: number, ok: boolean, summary: Record<string, unknown>, error?: string) =>
    recordSyncRun({ job, source, startedAt: new Date(started), ok, summary, error }).catch(() => {});
  const logPush = (label: string, r: { skipped?: string; subscriptions: number; sent: number; failed: number; removed: number }) =>
    console.log(r.skipped ? `[푸시 ${label}] 건너뜀: ${r.skipped}` : `[푸시 ${label}] 구독 ${r.subscriptions} / 보냄 ${r.sent} / 실패 ${r.failed} / 만료 삭제 ${r.removed}`);

  console.log(`[sync] job=${job}, AI 요약 ${process.env.GEMINI_API_KEY ? '켜짐' : '꺼짐 (GEMINI_API_KEY 없음)'}`);
  const startedAt = Date.now();
  let hasError = false;
  const logBacklog = (r: { picked: number; processed: number; failed: number; error?: string }) => {
    hasError ||= Boolean(r.error);
    console.log(`[밀린 요약] 대상 ${r.picked} / 요약 ${r.processed} / 실패 ${r.failed}${r.error ? ` / 오류: ${r.error}` : ''}`);
  };

  if (job === 'all' || job === 'notices') {
    const jobStarted = Date.now();
    const budget = createAiBudget();
    const noticeResults = await runNoticeSync(undefined, undefined, budget);
    for (const r of noticeResults) {
      hasError ||= Boolean(r.error);
      console.log(
        `[공지 ${r.category}] 목록 ${r.scraped} / 저장 ${r.processed} / 건너뜀 ${r.skipped} / 실패 ${r.failed} / 다음으로 미룸 ${r.deferred}${r.error ? ` / 오류: ${r.error}` : ''}`
      );
    }
    // 남은 요약 한도로 목록 밖의 밀린 공지 요약
    const backlog = await summarizeNoticeBacklog(budget, new Date(startedAt));
    logBacklog(backlog);
    // 보관 기간(6개월)이 지난 공지 삭제
    let retention: { cutoff: string; deleted: number } | { error: string };
    try {
      retention = await deleteExpiredNotices();
      console.log(`[보관 기간] ${retention.cutoff} 이전 공지 ${retention.deleted}건 삭제`);
    } catch (err) {
      retention = { error: err instanceof Error ? err.message : String(err) };
      console.warn('[보관 기간] 실패:', retention.error);
    }
    // 푸시 실패는 동기화 실패로 치지 않음 (공지는 이미 저장됨)
    let push: unknown;
    try {
      const r = await sendKeywordNoticePushes(noticeResults.flatMap((r) => r.newNotices));
      logPush('키워드', r);
      push = r;
    } catch (err) {
      push = { error: err instanceof Error ? err.message : String(err) };
      console.warn('[푸시 키워드] 실패:', err instanceof Error ? err.message : err);
    }
    const errors = noticeResults.filter((r) => r.error).map((r) => `${r.category}: ${r.error}`);
    if (backlog.error) errors.push(`밀린 요약: ${backlog.error}`);
    await record(
      'notices',
      jobStarted,
      errors.length === 0,
      {
        categories: noticeResults.map(({ newNotices, ...r }) => ({ ...r, newCount: newNotices.length })),
        newCount: noticeResults.reduce((n, r) => n + r.newNotices.length, 0),
        summarized: noticeResults.reduce((n, r) => n + r.processed, 0),
        backlog,
        retention,
        push,
      },
      errors.join(' / ') || undefined
    );
  }
  if (job === 'summaries') {
    if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY 가 없어 요약할 수 없습니다.');
    const limit = Math.min(60, Math.max(1, Number(process.env.SUMMARY_LIMIT) || 40));
    const backlog = await summarizeNoticeBacklog(createAiBudget(limit), new Date(startedAt));
    logBacklog(backlog);
    await record('summaries', startedAt, !backlog.error, { ...backlog }, backlog.error);
  }
  if (job === 'dday-push') {
    const r = await sendDdayPushes();
    logPush('D-Day', r);
    await record('dday-push', startedAt, true, { ...r });
  }
  if (job === 'all' || job === 'schedules') {
    const jobStarted = Date.now();
    const results = await runScheduleSync();
    for (const r of results) {
      hasError ||= Boolean(r.error);
      console.log(`[학사일정 ${r.year}] 저장 ${r.saved} / 삭제 ${r.removed}${r.error ? ` / 오류: ${r.error}` : ''}`);
    }
    const errors = results.filter((r) => r.error).map((r) => `${r.year}: ${r.error}`);
    await record('schedules', jobStarted, errors.length === 0, { years: results }, errors.join(' / ') || undefined);
  }

  console.log(`[sync] ${((Date.now() - startedAt) / 1000).toFixed(1)}초 ${hasError ? '— 일부 실패' : '— 완료'}`);
  if (hasError) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[sync] 실패:', err instanceof Error ? err.message : err);
  process.exit(1);
});
