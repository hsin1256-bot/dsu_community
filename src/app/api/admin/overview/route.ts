import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';
import { getAdminOverview } from '@/lib/db/admin';

export const dynamic = 'force-dynamic';

const FORBIDDEN = { success: false, error: '관리자만 볼 수 있어요.', code: 'FORBIDDEN' };

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return NextResponse.json(FORBIDDEN, { status: 403 });
  try {
    return NextResponse.json({ success: true, data: await getAdminOverview() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[admin overview]', err);
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : '불러오지 못했습니다.' }, { status: 500 });
  }
}
