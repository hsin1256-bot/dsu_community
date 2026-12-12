'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { featureForPath } from '@/lib/usage';

/** 화면을 열 때 기능 이름만 서버에 보냄 (관리자 대시보드 "자주 쓰는 기능"). 같은 화면을 연달아 열면 한 번만 */
export default function UsageTracker() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    const feature = pathname ? featureForPath(pathname) : null;
    if (!feature || last.current === pathname) return;
    last.current = pathname;
    const body = JSON.stringify({ feature });
    try {
      if (navigator.sendBeacon?.('/api/usage', new Blob([body], { type: 'application/json' }))) return;
    } catch {}
    fetch('/api/usage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }, [pathname]);

  return null;
}
