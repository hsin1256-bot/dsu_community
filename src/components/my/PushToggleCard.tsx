'use client';

import React, { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { PushStatus, getPushStatus, enablePush, disablePush } from '@/lib/push-client';

const HINT: Record<PushStatus, string> = {
  unconfigured: '준비 중이에요. 앱이 정식으로 배포되면 켤 수 있어요.',
  unsupported: '이 브라우저는 푸시 알림을 지원하지 않아요. 크롬이나 사파리 최신 버전에서 열어 주세요.',
  'ios-needs-install': '아이폰은 사파리 공유 버튼 → "홈 화면에 추가"로 앱을 설치한 뒤, 설치한 앱에서 켤 수 있어요.',
  denied: '알림 권한이 꺼져 있어요. 휴대폰 설정 → 알림에서 이 앱(브라우저)의 알림을 허용해 주세요.',
  off: '앱을 닫아도 키워드 공지와 D-Day 일정을 휴대폰 알림으로 받아요.',
  on: '새 키워드 공지는 올라온 뒤 1시간 안에, D-Day 일정은 매일 아침 8시에 알려 드려요.',
};

export default function PushToggleCard() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getPushStatus().then(setStatus);
  }, []);

  const canToggle = status === 'on' || status === 'off';

  const toggle = async () => {
    if (!canToggle || busy) return;
    setBusy(true);
    setError('');
    try {
      if (status === 'on') {
        await disablePush();
        setStatus('off');
      } else {
        setStatus(await enablePush());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '푸시 알림 설정을 바꾸지 못했어요.');
      setStatus(await getPushStatus());
    } finally {
      setBusy(false);
    }
  };

  const on = status === 'on';
  return (
    <section className="bg-white rounded-2xl border border-slate-100 p-4 space-y-2">
      <div className="flex items-center gap-3">
        <span className="w-8 h-8 rounded-xl bg-dongseo-50 text-dongseo-700 flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4" />
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-bold text-slate-900">휴대폰 푸시 알림</h2>
          <p className="text-[11px] text-slate-400 leading-relaxed">{status ? HINT[status] : '확인 중...'}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="휴대폰 푸시 알림"
          disabled={!canToggle || busy}
          onClick={toggle}
          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 disabled:opacity-40 ${on ? 'bg-dongseo-700' : 'bg-slate-300'}`}
        >
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      {on && (
        <p className="text-[11px] text-slate-400 leading-relaxed pl-11">
          아래 키워드·D-Day 설정이 그대로 적용돼요. 개인 일정은 이 기기에만 있어서 푸시로는 오지 않아요.
        </p>
      )}
      {error && <p className="text-[11px] text-red-600 pl-11">{error}</p>}
    </section>
  );
}
