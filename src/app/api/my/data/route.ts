import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/current-user';
import { parseAccountPatch } from '@/lib/account-data';
import { getUserAppData, patchUserAppData } from '@/lib/db/user-data';
import { checkMemoryRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

function loginRequired() {
  return NextResponse.json({ success: false, error: '로그인이 필요해요.', code: 'LOGIN_REQUIRED' }, { status: 401, headers: NO_STORE });
}

/** 내 계정에 저장된 보관함·개인 일정·알림 설정·키워드 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user.isAuthenticated || !user.id) return loginRequired();
  if (!checkMemoryRateLimit(`mydata:get:${user.id}`, 120, 10 * 60 * 1000).ok) {
    return NextResponse.json({ success: false, error: '잠시 후 다시 시도해 주세요.' }, { status: 429, headers: NO_STORE });
  }
  try {
    const data = await getUserAppData(user.id);
    return NextResponse.json({ success: true, data }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : '불러오지 못했어요.' }, { status: 500, headers: NO_STORE });
  }
}

/** PATCH { bookmarks?, schedules?, alertSettings?, keywords? } : 바뀐 항목만 계정에 저장 */
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user.isAuthenticated || !user.id) return loginRequired();
  if (!checkMemoryRateLimit(`mydata:patch:${user.id}`, 120, 10 * 60 * 1000).ok) {
    return NextResponse.json({ success: false, error: '잠시 후 다시 시도해 주세요.' }, { status: 429, headers: NO_STORE });
  }
  const parsed = parseAccountPatch(await req.json().catch(() => null));
  if ('error' in parsed) return NextResponse.json({ success: false, error: parsed.error }, { status: 400, headers: NO_STORE });
  try {
    await patchUserAppData(user.id, parsed.patch);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : '저장하지 못했어요.' }, { status: 500, headers: NO_STORE });
  }
}
