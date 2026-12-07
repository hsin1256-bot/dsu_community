'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Bus, Clock, ChevronDown, ChevronUp, Info, ExternalLink } from 'lucide-react';
import Header from '@/components/Header';
import {
  VILLAGE_BUS_ROUTES,
  BusRoute,
  DayType,
  RUSH_HOURS_LABEL,
  busStatus,
  formatInterval,
  formatTime,
  formatWait,
  intervalAt,
  isRushHour,
  nowKST,
  stopDepartures,
} from '@/lib/village-bus';

const SHUTTLE_INFO_URL = 'https://www.dongseo.ac.kr/kr/index.php?pCode=MN2000045';

/** 지금 시각(KST). 30초마다, 그리고 앱으로 돌아올 때 갱신 */
function useNow() {
  const [now, setNow] = useState<ReturnType<typeof nowKST> | null>(null);
  useEffect(() => {
    const tick = () => setNow(nowKST());
    tick();
    const id = setInterval(tick, 30_000);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return now;
}

function RouteCard({ route, dayType, now }: { route: BusRoute; dayType: DayType; now: number }) {
  const [stopIndex, setStopIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const stop = route.stops[stopIndex];
  const status = busStatus(route, stopIndex, dayType, now);
  const times = useMemo(() => stopDepartures(route, stopIndex, dayType), [route, stopIndex, dayType]);
  const first = times[0];
  const last = times[times.length - 1];
  const nextTime = status.kind === 'ended' ? null : status.next[0];
  const interval = intervalAt(route, status.kind === 'running' ? now : route.first, dayType);

  // 전체 시간표: 시(hour)별로 묶기
  const byHour = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const t of times) {
      const h = Math.floor(t / 60);
      map.set(h, [...(map.get(h) || []), t]);
    }
    return Array.from(map.entries());
  }, [times]);

  return (
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Bus className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900">{route.name}</h2>
            <p className="text-xs text-slate-500">{route.path}</p>
          </div>
        </div>

        {route.stops.length > 1 && (
          <div className="flex gap-1.5" role="tablist" aria-label={`${route.name} 출발 정류장`}>
            {route.stops.map((s, i) => (
              <button
                key={s.name}
                role="tab"
                aria-selected={i === stopIndex}
                onClick={() => setStopIndex(i)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                  i === stopIndex ? 'bg-dongseo-700 text-white border-dongseo-700' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {s.name} 출발
              </button>
            ))}
          </div>
        )}

        <div className="rounded-xl bg-slate-50 p-3">
          {status.kind === 'ended' ? (
            <>
              <p className="text-sm font-bold text-slate-500">오늘 운행이 끝났어요</p>
              <p className="text-xs text-slate-500 mt-0.5">
                내일 첫차 <span className="font-bold text-slate-700">{formatTime(status.first)}</span> ({stop.name} 출발)
              </p>
            </>
          ) : (
            <>
              <p className="text-[11px] font-semibold text-slate-500">
                {status.kind === 'before-first' ? '첫차' : '다음 차'} · {stop.name} {stop.kind === '기점' ? '출발' : '경유'}
              </p>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-slate-900 tabular-nums">{formatTime(nextTime!)}</span>
                <span className="text-sm font-bold text-dongseo-700">{formatWait(nextTime! - now)}</span>
              </div>
              {status.next.length > 1 && (
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  그다음 {status.next.slice(1).map(formatTime).join(' · ')}
                </p>
              )}
            </>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-slate-100 py-2">
            <p className="text-[10px] text-slate-400">첫차</p>
            <p className="text-sm font-bold text-slate-800 tabular-nums">{formatTime(first)}</p>
          </div>
          <div className="rounded-lg border border-slate-100 py-2">
            <p className="text-[10px] text-slate-400">막차</p>
            <p className="text-sm font-bold text-slate-800 tabular-nums">{formatTime(last)}</p>
          </div>
          <div className="rounded-lg border border-slate-100 py-2">
            <p className="text-[10px] text-slate-400">배차 간격</p>
            <p className="text-sm font-bold text-slate-800">{formatInterval(interval)}</p>
          </div>
        </div>
      </div>

      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-center gap-1 py-2.5 border-t border-slate-100 text-xs font-semibold text-slate-500 hover:bg-slate-50"
      >
        {open ? '시간표 접기' : '오늘 예상 시간표 전체 보기'}
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-1">
          {byHour.map(([h, list]) => (
            <div key={h} className="flex gap-3 text-xs tabular-nums">
              <span className="w-6 shrink-0 font-bold text-slate-400">{String(h).padStart(2, '0')}</span>
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
                {list.map((t) => (
                  <span
                    key={t}
                    className={
                      t === nextTime ? 'font-extrabold text-dongseo-700' : t < now ? 'text-slate-300 line-through' : 'text-slate-700'
                    }
                  >
                    {formatTime(t).slice(3)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function BusPage() {
  const now = useNow();
  const [manualDayType, setManualDayType] = useState<DayType | null>(null);
  const autoDayType: DayType = now?.isWeekend ? 'holiday' : 'weekday';
  const dayType = manualDayType ?? autoDayType;

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col pb-24">
      <Header title="마을버스" showBack />
      <div className="p-4 space-y-4">
        <section className="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
          <div className="flex items-center gap-2 text-slate-700">
            <Clock className="w-4 h-4" />
            <span className="text-sm font-bold tabular-nums">지금 {now ? formatTime(now.minute) : '--:--'}</span>
            {now && isRushHour(now.minute, dayType) && (
              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">출퇴근 시간대</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl" role="tablist" aria-label="시간표 종류">
            {(['weekday', 'holiday'] as DayType[]).map((d) => (
              <button
                key={d}
                role="tab"
                aria-selected={dayType === d}
                onClick={() => setManualDayType(d === autoDayType ? null : d)}
                className={`py-2 rounded-lg text-xs font-bold transition ${dayType === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
              >
                {d === 'weekday' ? '평일' : '주말·공휴일'}
                {now && d === autoDayType && <span className="ml-1 font-normal text-slate-400">(오늘)</span>}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">공휴일에는 &apos;주말·공휴일&apos;을 눌러 주세요.</p>
        </section>

        {now ? (
          VILLAGE_BUS_ROUTES.map((r) => <RouteCard key={r.id} route={r} dayType={dayType} now={now.minute} />)
        ) : (
          <div className="h-64 bg-white rounded-2xl border border-slate-100 animate-pulse" aria-busy="true" />
        )}

        <section className="text-[11px] text-slate-400 leading-relaxed px-1 space-y-1.5">
          <p className="flex gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
            <span>
              첫차·막차와 배차 간격으로 계산한 <b className="text-slate-500">예상 시간</b>이에요. 교통 상황에 따라 실제 출발 시간과 다를 수
              있어요. 출퇴근 시간대는 평일 {RUSH_HOURS_LABEL}로 계산했어요.
            </span>
          </p>
          <a
            href={SHUTTLE_INFO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-700"
          >
            학교 셔틀버스 안내 (학교 홈페이지) <ExternalLink className="w-3 h-3" />
          </a>
        </section>
      </div>
    </main>
  );
}
