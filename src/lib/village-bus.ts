/**
 * 마을버스(사상구) 예상 시간표.
 *
 * 공개된 정보는 첫차·막차 시각과 시간대별 "배차 간격"뿐이라, 첫차부터 간격을 더해 가며
 * 출발 시각을 계산합니다. 실제 출발 시각과는 다를 수 있으므로 화면에는 "예상"으로 표시합니다.
 * 시간은 모두 자정부터의 분(0~1439)으로 다룹니다.
 */

export type DayType = 'weekday' | 'holiday';

export interface Interval {
  min: number;
  max: number;
}

export interface BusStop {
  name: string;
  /** 기점 출발 후 이 정류장을 지나는 데 걸리는 분 */
  offset: number;
  kind: '기점' | '회차';
}

export interface BusRoute {
  id: string;
  name: string;
  path: string;
  stops: BusStop[];
  /** 기점 첫차·막차 (분) */
  first: number;
  last: number;
  intervals: { rush: Interval; normal: Interval; holiday: Interval };
}

const hm = (h: number, m: number) => h * 60 + m;

export const VILLAGE_BUS_ROUTES: BusRoute[] = [
  {
    id: '5',
    name: '사상5',
    path: '냉정역 ↔ 동서대',
    stops: [
      { name: '냉정역', offset: 0, kind: '기점' },
      { name: '동서대', offset: 8, kind: '회차' },
    ],
    first: hm(6, 30),
    last: hm(22, 10),
    intervals: { rush: { min: 10, max: 15 }, normal: { min: 10, max: 10 }, holiday: { min: 15, max: 15 } },
  },
  {
    id: '5-1',
    name: '사상5-1',
    path: '냉정역 ↔ 동서대 ↔ 스튜던트플라자',
    stops: [
      { name: '냉정역', offset: 0, kind: '기점' },
      { name: '냉정시장', offset: 7, kind: '회차' },
    ],
    first: hm(6, 30),
    last: hm(22, 10),
    intervals: { rush: { min: 8, max: 10 }, normal: { min: 8, max: 10 }, holiday: { min: 10, max: 10 } },
  },
  {
    id: '5-2',
    name: '사상5-2',
    path: '주례사거리 ↔ 스튜던트플라자 ↔ 동서대',
    stops: [{ name: '주례교차로', offset: 0, kind: '기점' }],
    first: hm(6, 30),
    last: hm(22, 10),
    intervals: { rush: { min: 25, max: 30 }, normal: { min: 30, max: 30 }, holiday: { min: 30, max: 30 } },
  },
];

/** 평일 출퇴근·등하교 시간대 (공개 정보에 없어 가정한 값) */
export const RUSH_HOURS: [number, number][] = [
  [hm(7, 0), hm(9, 30)],
  [hm(17, 0), hm(19, 30)],
];
export const RUSH_HOURS_LABEL = '07:00~09:30, 17:00~19:30';

export function isRushHour(minute: number, dayType: DayType): boolean {
  return dayType === 'weekday' && RUSH_HOURS.some(([s, e]) => minute >= s && minute < e);
}

export function intervalAt(route: BusRoute, minute: number, dayType: DayType): Interval {
  if (dayType === 'holiday') return route.intervals.holiday;
  return isRushHour(minute, dayType) ? route.intervals.rush : route.intervals.normal;
}

/** 계산에 쓰는 간격: 범위의 가운데 (예: 10~15분 → 13분) */
const representative = (i: Interval) => Math.round((i.min + i.max) / 2);

export function formatInterval(i: Interval): string {
  return i.min === i.max ? `약 ${i.min}분` : `약 ${i.min}~${i.max}분`;
}

/** 기점 기준 하루 예상 출발 시각 목록 (첫차·막차는 공개된 시각 그대로) */
export function baseDepartures(route: BusRoute, dayType: DayType): number[] {
  const times: number[] = [];
  for (let t = route.first; t < route.last; t += representative(intervalAt(route, t, dayType))) times.push(t);
  // 막차 직전 차와 너무 붙으면(3분 미만) 그 차는 빼고 막차를 넣음
  if (times.length && route.last - times[times.length - 1] < 3) times.pop();
  times.push(route.last);
  return times;
}

export function stopDepartures(route: BusRoute, stopIndex: number, dayType: DayType): number[] {
  const offset = route.stops[stopIndex]?.offset ?? 0;
  return baseDepartures(route, dayType).map((t) => t + offset);
}

export type BusStatus =
  | { kind: 'before-first'; first: number; next: number[] }
  | { kind: 'running'; next: number[] }
  | { kind: 'ended'; first: number };

/** 지금 시각 이후의 예상 출발 (같은 분에 출발하는 차 포함) */
export function busStatus(route: BusRoute, stopIndex: number, dayType: DayType, now: number, count = 3): BusStatus {
  const times = stopDepartures(route, stopIndex, dayType);
  const upcoming = times.filter((t) => t >= now).slice(0, count);
  if (!upcoming.length) return { kind: 'ended', first: times[0] };
  if (now < times[0]) return { kind: 'before-first', first: times[0], next: upcoming };
  return { kind: 'running', next: upcoming };
}

export function formatTime(minute: number): string {
  const m = ((minute % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function formatWait(minutes: number): string {
  if (minutes <= 0) return '곧 출발';
  if (minutes < 60) return `${minutes}분 후`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}시간 ${m}분 후` : `${h}시간 후`;
}

const KST_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
});

/** KST 기준 지금 분(0~1439)과 주말 여부 */
export function nowKST(date: Date = new Date()): { minute: number; isWeekend: boolean } {
  const parts = Object.fromEntries(KST_PARTS.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    minute: Number(parts.hour) * 60 + Number(parts.minute),
    isWeekend: parts.weekday === 'Sat' || parts.weekday === 'Sun',
  };
}
