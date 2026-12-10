import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';

export const dynamic = 'force-dynamic';

/** 지금 로그인한 사용자가 관리자인지 (마이 탭에 관리자 메뉴를 보일지 판단). 목록 자체는 알려주지 않음 */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  return NextResponse.json({ success: true, isAdmin: Boolean(admin) }, { headers: { 'Cache-Control': 'no-store' } });
}
