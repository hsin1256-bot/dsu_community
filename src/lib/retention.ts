import { todayKST } from '@/lib/date-kst';

/** 공지는 게시일 기준 이 기간만 보관합니다. 지난 공지는 동기화 때 DB 에서 지웁니다. */
export const NOTICE_RETENTION_MONTHS = 6;

/** 이 날짜(YYYY-MM-DD)보다 이전에 게시된 공지는 보관 기간이 지난 것 (KST 기준, 월말은 그달 마지막 날로) */
export function noticeRetentionCutoff(now: Date = new Date(), months = NOTICE_RETENTION_MONTHS): string {
  const [y, m, d] = todayKST(now).split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 - months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
