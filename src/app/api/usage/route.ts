import { NextRequest, NextResponse } from 'next/server';
import { isUsageFeature } from '@/lib/usage';
import { trackUsage } from '@/lib/db/admin';
import { checkMemoryRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * POST { feature } : 기능 이용 1회 (관리자 대시보드 "자주 쓰는 기능" 집계).
 * 날짜·기능 이름·횟수만 저장하고 누가 썼는지는 남기지 않습니다.
 * 집계를 부풀리지 못하게 IP 당 10분에 60회까지만 셉니다 (DB 를 아끼려고 메모리로 셈).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const feature = body?.feature;
  if (!isUsageFeature(feature) || feature === 'review_write') {
    return NextResponse.json({ success: false }, { status: 400 });
  }
  if (!checkMemoryRateLimit(`usage:${getClientIp(req)}`, 60, 10 * 60 * 1000).ok) {
    return new NextResponse(null, { status: 204 });
  }
  await trackUsage(feature);
  return new NextResponse(null, { status: 204 });
}
