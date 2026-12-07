import { NextRequest, NextResponse } from 'next/server';
import { sanitizePushPrefs, isAllowedPushEndpoint } from '@/lib/push-rules';
import { upsertPushSubscription, deletePushSubscription } from '@/lib/db/push';
import { getSupabaseAdmin } from '@/lib/supabase-client';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

/**
 * 휴대폰 푸시 구독 등록·조건 갱신(POST)과 해지(DELETE).
 *
 *   POST   { subscription: { endpoint, keys: { p256dh, auth } }, prefs }
 *   DELETE { endpoint }
 *
 */

export const dynamic = 'force-dynamic';

const isKey = (v: unknown, max: number): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]+={0,2}$/.test(v) && v.length <= max;

async function rateLimited(req: NextRequest) {
  if ((await checkRateLimit(`push:${getClientIp(req)}`, 30, 10 * 60 * 1000)).ok) return null;
  return NextResponse.json({ success: false, error: '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.' }, { status: 429 });
}

function notReady() {
  if (getSupabaseAdmin()) return null;
  return NextResponse.json({ success: false, error: '푸시 알림 서버가 아직 준비되지 않았어요.' }, { status: 503 });
}

export async function POST(req: NextRequest) {
  const limited = await rateLimited(req);
  if (limited) return limited;

  const body = await req.json().catch(() => null);
  const sub = body?.subscription;
  if (!isAllowedPushEndpoint(sub?.endpoint) || !isKey(sub?.keys?.p256dh, 200) || !isKey(sub?.keys?.auth, 100)) {
    return NextResponse.json({ success: false, error: '푸시 구독 정보가 올바르지 않아요.' }, { status: 400 });
  }
  const unavailable = notReady();
  if (unavailable) return unavailable;
  try {
    await upsertPushSubscription({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth }, sanitizePushPrefs(body?.prefs));
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[push subscribe]', err);
    return NextResponse.json({ success: false, error: '푸시 알림을 등록하지 못했어요.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const limited = await rateLimited(req);
  if (limited) return limited;

  const body = await req.json().catch(() => null);
  if (!isAllowedPushEndpoint(body?.endpoint)) {
    return NextResponse.json({ success: false, error: '푸시 구독 정보가 올바르지 않아요.' }, { status: 400 });
  }
  const unavailable = notReady();
  if (unavailable) return unavailable;
  try {
    await deletePushSubscription(body.endpoint);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[push unsubscribe]', err);
    return NextResponse.json({ success: false, error: '푸시 알림을 끄지 못했어요.' }, { status: 500 });
  }
}
