/**
 * 푸시 구독 저장소 (서버 전용, service_role).
 */
import { getSupabaseAdmin } from '@/lib/supabase-client';
import { PushPrefs, sanitizePushPrefs } from '@/lib/push-rules';

export interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  prefs: PushPrefs;
  failCount: number;
}

function admin() {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('SUPABASE_SERVICE_ROLE_KEY 가 없어 푸시 구독을 처리할 수 없습니다.');
  return client;
}

export async function upsertPushSubscription(sub: { endpoint: string; p256dh: string; auth: string }, prefs: PushPrefs) {
  const { error } = await admin()
    .from('push_subscriptions')
    .upsert(
      { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, prefs, fail_count: 0, updated_at: new Date().toISOString() },
      { onConflict: 'endpoint' }
    );
  if (error) throw new Error(`push_subscriptions 저장 실패: ${error.message}`);
}

export async function deletePushSubscription(endpoint: string) {
  const { error } = await admin().from('push_subscriptions').delete().eq('endpoint', endpoint);
  if (error) throw new Error(`push_subscriptions 삭제 실패: ${error.message}`);
}

/** 모든 구독 (페이지 단위로 끝까지) */
export async function listPushSubscriptions(): Promise<PushSubscriptionRow[]> {
  const rows: PushSubscriptionRow[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin()
      .from('push_subscriptions')
      .select('endpoint,p256dh,auth,prefs,fail_count')
      .order('created_at', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`push_subscriptions 조회 실패: ${error.message}`);
    for (const r of data || []) {
      rows.push({ endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, prefs: sanitizePushPrefs(r.prefs), failCount: r.fail_count });
    }
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export async function markPushResult(endpoint: string, ok: boolean, prevFailCount: number) {
  await admin()
    .from('push_subscriptions')
    .update(ok ? { fail_count: 0, last_sent_at: new Date().toISOString() } : { fail_count: prevFailCount + 1 })
    .eq('endpoint', endpoint);
}
