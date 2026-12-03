'use client';

/**
 * 휴대폰 푸시 알림 (브라우저 쪽). 서버에는 구독 정보와 알림 조건만 보냅니다.
 * 로그인과 상관없이 기기 단위로 동작합니다.
 */
import { getAlertSettings } from '@/lib/alert-settings';
import { getKeywordAlerts } from '@/lib/keyword-alerts';
import type { PushPrefs } from '@/lib/push-rules';

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
const SW_URL = '/sw.js';

export type PushStatus =
  | 'unconfigured' // 서버 키가 아직 없음 (운영 준비 중)
  | 'unsupported' // 이 브라우저는 푸시 불가
  | 'ios-needs-install' // 아이폰: 홈 화면에 추가해야 가능
  | 'denied' // 이용자가 알림 권한을 거부함
  | 'off'
  | 'on';

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function currentPushPrefs(): PushPrefs {
  const s = getAlertSettings();
  return {
    keywordEnabled: s.keyword.enabled,
    keywords: getKeywordAlerts(),
    dday: {
      enabled: s.dday.enabled,
      daysBefore: s.dday.daysBefore,
      categories: s.dday.categories,
      importantOnly: s.dday.importantOnly,
      pinnedIds: s.dday.pinnedIds.filter((id) => !id.startsWith('personal-')),
    },
  };
}

async function existingSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function getPushStatus(): Promise<PushStatus> {
  if (typeof window === 'undefined') return 'unsupported';
  if (!VAPID_PUBLIC_KEY) return 'unconfigured';
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!supported) return isIOS() && !isStandalone() ? 'ios-needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return (await existingSubscription()) ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function saveToServer(sub: PushSubscription) {
  const res = await fetch('/api/push/subscription', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON(), prefs: currentPushPrefs() }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || '푸시 알림을 등록하지 못했어요.');
}

/** 알림 권한 요청 → 구독 → 서버 등록. 버튼을 누른 직후에 불러야 합니다 (아이폰 권한 요청 조건). */
export async function enablePush(): Promise<PushStatus> {
  const status = await getPushStatus();
  if (status !== 'off' && status !== 'on') return status;

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';

  const reg = await navigator.serviceWorker.register(SW_URL, { scope: '/' });
  await navigator.serviceWorker.ready;
  let sub: PushSubscription;
  try {
    sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource }));
  } catch (err) {
    console.warn('[push] subscribe 실패', err);
    throw new Error('이 브라우저에서 푸시 알림을 등록하지 못했어요. 브라우저를 최신 버전으로 업데이트하거나 다른 브라우저에서 시도해 주세요.');
  }
  try {
    await saveToServer(sub);
  } catch (err) {
    await sub.unsubscribe().catch(() => {});
    throw err;
  }
  return 'on';
}

export async function disablePush(): Promise<void> {
  const sub = await existingSubscription();
  if (!sub) return;
  await fetch('/api/push/subscription', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => {});
  await sub.unsubscribe();
}

/** 알림 설정이 바뀌면 서버의 조건도 갱신 (구독 중일 때만) */
export async function syncPushPrefs(): Promise<void> {
  if (typeof window === 'undefined' || !VAPID_PUBLIC_KEY || !('serviceWorker' in navigator)) return;
  try {
    const sub = await existingSubscription();
    if (sub) await saveToServer(sub);
  } catch (err) {
    console.warn('[push] 알림 조건 갱신 실패', err);
  }
}
