'use client';

import { useEffect } from 'react';
import { ALERT_SETTINGS_EVENT } from '@/lib/alert-settings';
import { syncPushPrefs } from '@/lib/push-client';

/**
 * 알림 설정·키워드가 바뀌면 (어느 화면에서든) 서버의 푸시 조건을 갱신합니다.
 * 연달아 바뀌면 마지막 한 번만 보냅니다.
 */
export default function PushPrefsSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void syncPushPrefs(), 1500);
    };
    const events = [ALERT_SETTINGS_EVENT, 'dsu_keywords_updated'];
    events.forEach((e) => window.addEventListener(e, schedule));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, schedule));
    };
  }, []);
  return null;
}
