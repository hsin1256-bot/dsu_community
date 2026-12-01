import { NextRequest, NextResponse } from 'next/server';
import { getGvSyncState, syncGvWeeklyMenuToSupabase } from '@/lib/gv-menu-sync';
import { isCronAuthorized } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET /api/cafeteria/gv-sync
 * DB 에 반영된 글빌 식단표 상태만 돌려줍니다. (학교 사이트·Gemini 호출 없음)
 */
export async function GET() {
  try {
    const state = await getGvSyncState();
    return NextResponse.json({ success: true, state });
  } catch {
    return NextResponse.json({ success: false, error: '동기화 상태를 불러오지 못했습니다.' }, { status: 500 });
  }
}

/**
 * POST /api/cafeteria/gv-sync[?force=true]
 * Authorization: Bearer <CRON_SECRET>  (CRON_SECRET 이 없으면 항상 401)
 * 학생생활관 사이트 크롤링 → Gemini 파싱 → DB 반영. 보통은 GitHub Actions 가 scripts/sync-gv-menu.ts 로 실행합니다.
 */
export async function POST(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const force = new URL(req.url).searchParams.get('force') === 'true';
    const result = await syncGvWeeklyMenuToSupabase({ force });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('[GV-Sync API]', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : '글빌 식단표 업데이트 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
