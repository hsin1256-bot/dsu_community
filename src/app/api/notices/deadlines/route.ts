import { NextRequest, NextResponse } from 'next/server';
import { getNoticeDeadlines } from '@/lib/db/notices';

export const dynamic = 'force-dynamic';

const ALLOWED = ['취업'];

/** 캘린더용 공지 마감일: GET /api/notices/deadlines?category=취업&from=YYYY-MM-DD */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const category = searchParams.get('category') || '취업';
  const from = searchParams.get('from') || '';
  if (!ALLOWED.includes(category)) {
    return NextResponse.json({ success: false, error: '지원하지 않는 분류입니다.' }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return NextResponse.json({ success: false, error: 'from 은 YYYY-MM-DD 형식이어야 합니다.' }, { status: 400 });
  }
  try {
    const data = await getNoticeDeadlines(category, from);
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'public, max-age=300' } });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : '불러오지 못했습니다.' }, { status: 500 });
  }
}
