/**
 * 푸시 발송 (서버 전용). 동기화 스크립트(GitHub Actions)와 /api/sync 에서 호출합니다.
 *
 * 필요한 환경 변수 (없으면 발송하지 않고 건너뜀):
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT(예: mailto:운영팀메일)
 */
import webpush from 'web-push';
import type { AcademicSchedule, Notice } from '@/types';
import { checkNoticeKeywordMatch, ddayPushHits } from '@/lib/push-rules';
import { listPushSubscriptions, deletePushSubscription, markPushResult, PushSubscriptionRow } from '@/lib/db/push';
import { getSchedulesByYearRange } from '@/lib/db/schedules';
import { todayKST, daysBetween } from '@/lib/date-kst';

export interface PushPayload {
  title: string;
  body: string;
  /** 알림을 누르면 열 앱 안 경로 */
  url: string;
  /** 같은 tag 의 알림은 휴대폰에서 하나로 합쳐짐 */
  tag: string;
}

export interface PushRunResult {
  skipped?: string;
  subscriptions: number;
  sent: number;
  failed: number;
  removed: number;
}

/** 연속 실패가 이만큼 쌓이면 구독을 지움 (앱 삭제·권한 해제 등) */
const MAX_FAILS = 5;
const SEND_CONCURRENCY = 10;

let configured: boolean | null = null;
export function isPushConfigured(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
  if (!pub || !priv) return (configured = false);
  webpush.setVapidDetails(subject, pub, priv);
  return (configured = true);
}

/** 한 기기에 발송. 만료된 구독(404/410)이나 실패가 쌓인 구독은 지움 */
async function sendOne(sub: PushSubscriptionRow, payload: PushPayload): Promise<'sent' | 'failed' | 'removed'> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: 60 * 60 * 12, urgency: 'normal', timeout: 10_000 }
    );
    await markPushResult(sub.endpoint, true, sub.failCount);
    return 'sent';
  } catch (err: any) {
    const status = err?.statusCode;
    if (status === 404 || status === 410 || sub.failCount + 1 >= MAX_FAILS) {
      await deletePushSubscription(sub.endpoint).catch(() => {});
      return 'removed';
    }
    await markPushResult(sub.endpoint, false, sub.failCount).catch(() => {});
    console.warn(`[push] 발송 실패 (${status ?? err?.message ?? 'unknown'})`);
    return 'failed';
  }
}

/** 구독마다 보낼 알림을 정해서 발송 (payloadFor 가 null 이면 그 기기는 건너뜀) */
async function fanOut(payloadFor: (sub: PushSubscriptionRow) => PushPayload | null): Promise<PushRunResult> {
  if (!isPushConfigured()) {
    return { skipped: 'VAPID 키가 없어 푸시를 보내지 않았습니다.', subscriptions: 0, sent: 0, failed: 0, removed: 0 };
  }
  const subs = await listPushSubscriptions();
  const result: PushRunResult = { subscriptions: subs.length, sent: 0, failed: 0, removed: 0 };
  const jobs = subs.map((s) => ({ sub: s, payload: payloadFor(s) })).filter((j) => j.payload);
  for (let i = 0; i < jobs.length; i += SEND_CONCURRENCY) {
    const outcomes = await Promise.all(jobs.slice(i, i + SEND_CONCURRENCY).map((j) => sendOne(j.sub, j.payload!)));
    for (const o of outcomes) result[o]++;
  }
  return result;
}

/** 키워드에 맞는 새 공지 알림. 공지가 여러 건이면 한 알림으로 묶음 */
export function buildKeywordPayload(sub: PushSubscriptionRow, newNotices: Notice[]): PushPayload | null {
  if (!sub.prefs.keywordEnabled || sub.prefs.keywords.length === 0) return null;
  const matched = newNotices
    .map((n) => ({ n, kw: checkNoticeKeywordMatch(n, sub.prefs.keywords).matchedKeywords }))
    .filter((m) => m.kw.length > 0);
  if (matched.length === 0) return null;
  if (matched.length === 1) {
    const { n, kw } = matched[0];
    return { title: `[${kw.join(', ')}] 새 공지`, body: n.title, url: `/notices/${n.id}`, tag: `notice-${n.id}` };
  }
  const allKw = Array.from(new Set(matched.flatMap((m) => m.kw)));
  return {
    title: `[${allKw.slice(0, 3).join(', ')}] 새 공지 ${matched.length}건`,
    body: matched.slice(0, 3).map((m) => `· ${m.n.title}`).join('\n'),
    url: '/alerts',
    tag: 'notice-batch',
  };
}

/** 게시일이 이보다 오래된 공지는 새로 저장돼도 알리지 않음 (DB 를 비우고 다시 채울 때 알림 폭탄 방지) */
const NOTICE_PUSH_MAX_AGE_DAYS = 3;

export async function sendKeywordNoticePushes(newNotices: Notice[], today = todayKST()): Promise<PushRunResult> {
  newNotices = newNotices.filter((n) => daysBetween(n.date, today) <= NOTICE_PUSH_MAX_AGE_DAYS);
  if (newNotices.length === 0) return { skipped: '새 공지 없음', subscriptions: 0, sent: 0, failed: 0, removed: 0 };
  return fanOut((sub) => buildKeywordPayload(sub, newNotices));
}

export function buildDdayPayload(sub: PushSubscriptionRow, schedules: AcademicSchedule[], today: string): PushPayload | null {
  const hits = ddayPushHits(sub.prefs, schedules, today);
  if (hits.length === 0) return null;
  const label = (d: number) => (d === 0 ? 'D-Day' : `D-${d}`);
  const first = hits[0];
  return {
    title: hits.length === 1 ? `${label(first.daysLeft)} ${first.title}` : `다가오는 학사일정 ${hits.length}건`,
    body: hits.length === 1 ? `${first.startDate} 시작` : hits.slice(0, 4).map((h) => `${label(h.daysLeft)} ${h.title}`).join('\n'),
    url: '/schedule',
    tag: `dday-${today}`,
  };
}

/** 매일 아침 한 번: 오늘 D-Day 조건에 맞는 학사일정 알림 */
export async function sendDdayPushes(today = todayKST()): Promise<PushRunResult> {
  const year = Number(today.slice(0, 4));
  const { data: schedules } = await getSchedulesByYearRange(year, year + 1);
  return fanOut((sub) => buildDdayPayload(sub, schedules, today));
}
