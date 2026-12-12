import { NextRequest, NextResponse } from 'next/server';
import { runNoticeSync, summarizeNoticeBacklog, createAiBudget, BacklogResult } from '@/lib/notice-pipeline';
import { runScheduleSync } from '@/lib/schedule-sync';
import { isSyncableCategory, SYNCABLE_CATEGORIES } from '@/lib/dsu/notice-crawler';
import { getSupabaseAdmin } from '@/lib/supabase-client';
import { isCronAuthorized } from '@/lib/cron-auth';
import { sendKeywordNoticePushes, sendDdayPushes, PushRunResult } from '@/lib/push-sender';
import { recordSyncRun, deleteExpiredNotices } from '@/lib/db/admin';

/**
 * 예약 동기화 엔드포인트 (GitHub Actions / Vercel Cron 에서 호출)
 *
 *   GET|POST /api/sync?job=all|notices|schedules|dday-push&category=학사&limit=15
 *   Authorization: Bearer <CRON_SECRET>
 *
 * CRON_SECRET 이 설정되지 않으면 항상 401 입니다.
 */

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handle(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const job = searchParams.get('job') || 'all';
  const categoryParam = searchParams.get('category');
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '15', 10) || 15));

  if (!['all', 'notices', 'schedules', 'dday-push'].includes(job)) {
    return NextResponse.json({ success: false, error: `알 수 없는 job: ${job}` }, { status: 400 });
  }
  if (categoryParam && !isSyncableCategory(categoryParam)) {
    return NextResponse.json({ success: false, error: `알 수 없는 category: ${categoryParam}` }, { status: 400 });
  }

  // 저장할 수 없으면 크롤링·Gemini 호출을 시작하지 않음 (비용/학교 서버 부하 낭비 방지)
  if (!getSupabaseAdmin()) {
    return NextResponse.json(
      { success: false, error: 'SUPABASE_SERVICE_ROLE_KEY 가 설정되지 않아 동기화를 실행할 수 없습니다.' },
      { status: 503 }
    );
  }

  const startedAt = Date.now();
  const budget = createAiBudget();
  const notices =
    job === 'all' || job === 'notices'
      ? await runNoticeSync(categoryParam && isSyncableCategory(categoryParam) ? [categoryParam] : SYNCABLE_CATEGORIES, limit, budget)
      : undefined;
  // 60초 제한이 있어 밀린 요약은 남은 한도 중 최대 3건만
  let backlog: BacklogResult | undefined;
  if (notices) backlog = await summarizeNoticeBacklog({ remaining: Math.min(3, budget.remaining) }, new Date(startedAt));
  const schedules = job === 'all' || job === 'schedules' ? await runScheduleSync() : undefined;

  // 푸시 실패는 동기화 실패로 치지 않음
  let push: PushRunResult | { error: string } | undefined;
  try {
    if (notices) push = await sendKeywordNoticePushes(notices.flatMap((r) => r.newNotices));
    if (job === 'dday-push') push = await sendDdayPushes();
  } catch (err) {
    push = { error: err instanceof Error ? err.message : String(err) };
  }

  // 보관 기간(6개월)이 지난 공지 삭제
  let retention: { cutoff: string; deleted: number } | { error: string } | undefined;
  if (notices) {
    try {
      retention = await deleteExpiredNotices();
    } catch (err) {
      retention = { error: err instanceof Error ? err.message : String(err) };
    }
  }

  const hasError = [...(notices || []), ...(schedules || [])].some((r) => r.error);

  // 관리자 대시보드용 실행 기록
  const started = new Date(startedAt);
  if (notices) {
    const errs = notices.filter((r) => r.error).map((r) => `${r.category}: ${r.error}`);
    await recordSyncRun({
      job: 'notices',
      source: 'api',
      startedAt: started,
      ok: errs.length === 0,
      summary: {
        categories: notices.map(({ newNotices, ...r }) => ({ ...r, newCount: newNotices.length })),
        newCount: notices.reduce((n, r) => n + r.newNotices.length, 0),
        backlog,
        retention,
        push,
      },
      error: errs.join(' / ') || null,
    }).catch(() => {});
  }
  if (schedules) {
    const errs = schedules.filter((r) => r.error).map((r) => `${r.year}: ${r.error}`);
    await recordSyncRun({ job: 'schedules', source: 'api', startedAt: started, ok: errs.length === 0, summary: { years: schedules }, error: errs.join(' / ') || null }).catch(() => {});
  }
  if (job === 'dday-push') {
    await recordSyncRun({ job: 'dday-push', source: 'api', startedAt: started, ok: !(push && 'error' in push), summary: { ...(push || {}) } }).catch(() => {});
  }
  return NextResponse.json(
    {
      success: !hasError,
      elapsedMs: Date.now() - startedAt,
      // 응답에는 공지 본문을 싣지 않음
      notices: notices?.map(({ newNotices, ...r }) => ({ ...r, newCount: newNotices.length })),
      backlog,
      retention,
      schedules,
      push,
    },
    { status: hasError ? 207 : 200 }
  );
}

export const GET = handle;
export const POST = handle;
