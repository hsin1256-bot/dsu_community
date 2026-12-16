'use client';

import { useEffect } from 'react';
import { useCurrentUser } from '@/lib/use-current-user';
import { ACCOUNT_DATA_KEYS, ACCOUNT_DATA_STORAGE } from '@/lib/account-data';
import {
  flushAccountSync,
  noteLocalChange,
  refreshAccountSync,
  startAccountSync,
  stopAccountSync,
} from '@/lib/account-sync';

/** 로그인하면 보관함·개인 일정·알림 설정·키워드를 계정과 맞춥니다 (account-sync.ts) */
export default function AccountSync() {
  const { user, loading } = useCurrentUser();

  useEffect(() => {
    if (loading) return;
    if (user.id) void startAccountSync(user.id);
    else stopAccountSync();
  }, [loading, user.id]);

  useEffect(() => {
    const listeners = ACCOUNT_DATA_KEYS.map((key) => {
      const fn = () => noteLocalChange(key);
      window.addEventListener(ACCOUNT_DATA_STORAGE[key].event, fn);
      return [ACCOUNT_DATA_STORAGE[key].event, fn] as const;
    });
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refreshAccountSync();
      else void flushAccountSync(true);
    };
    const onPageHide = () => void flushAccountSync(true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      listeners.forEach(([event, fn]) => window.removeEventListener(event, fn));
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  return null;
}
