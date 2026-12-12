import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';
import { getReportGroups, resolveReports } from '@/lib/db/admin';

export const dynamic = 'force-dynamic';

const FORBIDDEN = { success: false, error: '관리자만 볼 수 있어요.', code: 'FORBIDDEN' };

/** GET /api/admin/reports?status=pending|all : 리뷰별로 묶은 신고 */
export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json(FORBIDDEN, { status: 403 });
  const status = new URL(req.url).searchParams.get('status') === 'all' ? 'all' : 'pending';
  try {
    return NextResponse.json({ success: true, data: await getReportGroups(status) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : '불러오지 못했습니다.' }, { status: 500 });
  }
}

/** POST { reviewId, action: 'dismiss' | 'delete' } */
export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json(FORBIDDEN, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const { reviewId, action } = body ?? {};
  if (typeof reviewId !== 'string' || !/^[\w-]{1,64}$/.test(reviewId) || !['dismiss', 'delete'].includes(action)) {
    return NextResponse.json({ success: false, error: 'reviewId 와 action(dismiss|delete) 이 필요합니다.' }, { status: 400 });
  }
  try {
    await resolveReports(reviewId, action);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : '처리하지 못했습니다.' }, { status: 500 });
  }
}
