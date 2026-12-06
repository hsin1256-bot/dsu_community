'use client';

import { Notice } from '@/types';
import { checkNoticeKeywordMatch as matchKeywords } from '@/lib/push-rules';

const KEYWORDS_STORAGE_KEY = 'dsu_notice_keyword_alerts';
const LAST_CHECKED_KEY = 'dsu_notice_last_checked_timestamp';

// 1. 등록된 알림 키워드 목록 조회
export function getKeywordAlerts(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEYWORDS_STORAGE_KEY);
    if (!raw) {
      // 기본 추천 키워드 초기값
      const defaultKeywords = ['장학금', '수강신청'];
      localStorage.setItem(KEYWORDS_STORAGE_KEY, JSON.stringify(defaultKeywords));
      return defaultKeywords;
    }
    return JSON.parse(raw);
  } catch {
    return ['장학금', '수강신청'];
  }
}

// 2. 새 알림 키워드 추가
export function addKeywordAlert(keyword: string): boolean {
  if (typeof window === 'undefined') return false;
  const trimmed = keyword.trim();
  if (!trimmed) return false;

  const current = getKeywordAlerts();
  if (current.includes(trimmed)) return false;

  const updated = [...current, trimmed];
  localStorage.setItem(KEYWORDS_STORAGE_KEY, JSON.stringify(updated));
  window.dispatchEvent(new Event('dsu_keywords_updated'));
  return true;
}

// 3. 키워드 삭제
export function removeKeywordAlert(keyword: string): boolean {
  if (typeof window === 'undefined') return false;
  const current = getKeywordAlerts();
  const updated = current.filter(k => k !== keyword);
  localStorage.setItem(KEYWORDS_STORAGE_KEY, JSON.stringify(updated));
  window.dispatchEvent(new Event('dsu_keywords_updated'));
  return true;
}

// 4. 공지와 키워드 매칭 검사 (규칙은 서버 푸시와 같은 push-rules.ts 에 있음)
export function checkNoticeKeywordMatch(
  notice: Notice,
  userKeywords?: string[]
): { isMatched: boolean; matchedKeywords: string[] } {
  return matchKeywords(notice, userKeywords || getKeywordAlerts());
}
