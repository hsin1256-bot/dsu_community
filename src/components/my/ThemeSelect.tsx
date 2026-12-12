'use client';

import React, { useEffect, useState } from 'react';
import { Monitor, Sun, Moon } from 'lucide-react';
import { getThemePref, setThemePref, ThemePref } from '@/lib/theme';

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: '시스템', icon: Monitor },
  { value: 'light', label: '라이트', icon: Sun },
  { value: 'dark', label: '다크', icon: Moon },
];

export default function ThemeSelect() {
  const [pref, setPref] = useState<ThemePref | null>(null);
  useEffect(() => setPref(getThemePref()), []);

  return (
    <section>
      <h2 className="text-[11px] font-bold text-slate-400 px-1 mb-1.5">화면</h2>
      <div className="bg-white rounded-2xl border border-slate-100 p-3 space-y-2">
        <p className="text-sm font-bold text-slate-800">화면 모드</p>
        <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl" role="radiogroup" aria-label="화면 모드">
          {OPTIONS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              role="radio"
              aria-checked={pref === value}
              onClick={() => {
                setThemePref(value);
                setPref(value);
              }}
              className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition ${
                pref === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-400">시스템: 휴대폰의 라이트/다크 설정을 따라가요.</p>
      </div>
    </section>
  );
}
