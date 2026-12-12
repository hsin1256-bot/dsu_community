import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/current-user';
import { getReviewsByUser } from '@/lib/db/cafeteria';

export const dynamic = 'force-dynamic';

/** 내가 쓴 학식 리뷰 (로그인 필요). 수정·삭제는 /api/cafeteria/reviews 의 PATCH·DELETE 를 씀 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user.isAuthenticated || !user.id) {
    return NextResponse.json({ success: false, error: '로그인한 뒤 볼 수 있어요.', code: 'LOGIN_REQUIRED' }, { status: 401 });
  }
  try {
    const data = await getReviewsByUser(user.id);
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : '내 리뷰를 불러오지 못했습니다.' }, { status: 500 });
  }
}
