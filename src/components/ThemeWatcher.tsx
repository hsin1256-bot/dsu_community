'use client';

import { useEffect } from 'react';
import { applyTheme, getThemePref, THEME_EVENT } from '@/lib/theme';

/** "시스템" 모드일 때 휴대폰의 라이트/다크 전환을 바로 따라감 */
export default function ThemeWatcher() {
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onSystem = () => getThemePref() === 'system' && applyTheme('system');
    const onStorage = (e: StorageEvent) => e.key === null || e.key === 'dsu_theme' ? applyTheme() : undefined;
    applyTheme();
    mq?.addEventListener?.('change', onSystem);
    window.addEventListener('storage', onStorage);
    window.addEventListener(THEME_EVENT, onSystem);
    return () => {
      mq?.removeEventListener?.('change', onSystem);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(THEME_EVENT, onSystem);
    };
  }, []);
  return null;
}
