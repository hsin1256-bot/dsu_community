/**
 * 알림 조건 (서버 푸시 발송 + 앱 안 알림함 공용, 순수 함수).
 * 'use client' 가 없어서 서버(동기화 스크립트, API)와 브라우저 양쪽에서 import 할 수 있습니다.
 */
import type { AcademicSchedule, Notice } from '@/types';
import { daysBetween } from '@/lib/date-kst';

export const PUSH_MAX_KEYWORDS = 20;
export const PUSH_MAX_KEYWORD_LENGTH = 20;
const ACADEMIC_CATEGORY_SET = new Set(['수강/성적', '등록/장학', '시험', '휴학/복학', '행사']);
const DDAY_VALUES = new Set([30, 14, 7, 3, 1, 0]);

/** 서버에 저장하는 푸시 조건 (기기의 알림 설정 중 서버가 알 수 있는 부분) */
export interface PushPrefs {
  keywordEnabled: boolean;
  keywords: string[];
  dday: {
    enabled: boolean;
    daysBefore: number[];
    categories: string[];
    importantOnly: boolean;
    /** 캘린더에서 직접 고른 학사일정 id (개인 일정은 기기에만 있어 제외) */
    pinnedIds: string[];
  };
}

const strList = (v: unknown, max: number, maxLen: number): string[] =>
  Array.isArray(v)
    ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter((x) => x && x.length <= maxLen))).slice(0, max)
    : [];

/** 요청 본문에서 받은 값을 허용된 형태로만 정리 (모르는 값은 버림) */
export function sanitizePushPrefs(raw: unknown): PushPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const d = (r.dday && typeof r.dday === 'object' ? r.dday : {}) as Record<string, any>;
  return {
    keywordEnabled: r.keywordEnabled === true,
    keywords: strList(r.keywords, PUSH_MAX_KEYWORDS, PUSH_MAX_KEYWORD_LENGTH),
    dday: {
      enabled: d.enabled === true,
      daysBefore: Array.isArray(d.daysBefore) ? Array.from(new Set(d.daysBefore.filter((n: unknown) => typeof n === 'number' && DDAY_VALUES.has(n)))) as number[] : [],
      categories: strList(d.categories, 10, 20).filter((c) => ACADEMIC_CATEGORY_SET.has(c)),
      importantOnly: d.importantOnly === true,
      pinnedIds: strList(d.pinnedIds, 100, 100).filter((id) => !id.startsWith('personal-')),
    },
  };
}

/** 공지와 키워드 매칭 (AI 키워드 → 제목 → 본문 순) */
export function checkNoticeKeywordMatch(
  notice: Pick<Notice, 'title'> & Partial<Pick<Notice, 'contentText' | 'aiKeywords'>>,
  keywords: string[]
): { isMatched: boolean; matchedKeywords: string[] } {
  if (!keywords.length) return { isMatched: false, matchedKeywords: [] };
  const titleLower = notice.title.toLowerCase();
  const contentLower = (notice.contentText || '').toLowerCase();
  const aiKeywords = (notice.aiKeywords || []).map((k) => k.toLowerCase());

  const matchedKeywords = keywords.filter((kw) => {
    const kwLower = kw.toLowerCase();
    return (
      aiKeywords.some((ak) => ak.includes(kwLower) || kwLower.includes(ak)) ||
      titleLower.includes(kwLower) ||
      contentLower.includes(kwLower)
    );
  });
  return { isMatched: matchedKeywords.length > 0, matchedKeywords };
}

/**
 * 오늘 푸시로 알릴 D-Day 학사일정.
 * - 고른 날짜(daysBefore)에 해당하는 일정만 (푸시는 하루 한 번이라 매일 보내지 않음)
 * - 직접 고른 일정(pinnedIds)은 분류·중요 조건과 상관없이 포함
 */
export function ddayPushHits(
  prefs: PushPrefs,
  schedules: Pick<AcademicSchedule, 'id' | 'title' | 'startDate' | 'category' | 'isImportant'>[],
  today: string
): { id: string; title: string; startDate: string; daysLeft: number }[] {
  const { dday } = prefs;
  if (!dday.enabled || dday.daysBefore.length === 0) return [];
  const hits = [];
  for (const s of schedules) {
    const daysLeft = daysBetween(today, s.startDate);
    if (daysLeft < 0 || !dday.daysBefore.includes(daysLeft)) continue;
    const pinned = dday.pinnedIds.includes(s.id);
    const matches = dday.categories.includes(s.category) && (!dday.importantOnly || Boolean(s.isImportant));
    if (pinned || matches) hits.push({ id: s.id, title: s.title, startDate: s.startDate, daysLeft });
  }
  return hits.sort((a, b) => a.daysLeft - b.daysLeft || a.title.localeCompare(b.title));
}

/**
 * 서버가 이 주소로 요청을 보내므로, 알려진 브라우저 푸시 서비스 주소만 받습니다.
 */
const PUSH_SERVICE_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge(일부), Android
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, // Safari, iOS 홈 화면 앱
  /\.notify\.windows\.com$/, // Edge (Windows)
];

export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && PUSH_SERVICE_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

