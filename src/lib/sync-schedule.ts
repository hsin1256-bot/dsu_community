/**
 * 동기화 예약 시각 (KST). .github/workflows/sync.yml · sync-gv-menu.yml 의 cron 과 같아야 합니다.
 * GitHub Actions 예약 실행은 몇 분~수십 분 늦게 시작될 수 있습니다.
 */
export const SYNC_JOBS = {
  notices: { label: '공지 크롤링', schedule: '평일 09~18시 매시 정각' },
  schedules: { label: '학사일정', schedule: '매일 03:30' },
  'gv-menu': { label: '글빌 식단표', schedule: '금 12:30·14:00·15:30, 월 08:00' },
  'dday-push': { label: 'D-Day 푸시', schedule: '매일 08:00' },
  summaries: { label: '밀린 AI 요약 (수동)', schedule: '수동 실행' },
} as const;

export type SyncJobKey = keyof typeof SYNC_JOBS;

/** [요일(0=일)[], 시, 분][] */
const RULES: Record<SyncJobKey, [number[], number, number][]> = {
  notices: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map((h) => [[1, 2, 3, 4, 5], h, 0] as [number[], number, number]),
  schedules: [[[0, 1, 2, 3, 4, 5, 6], 3, 30]],
  'gv-menu': [
    [[5], 12, 30],
    [[5], 14, 0],
    [[5], 15, 30],
    [[1], 8, 0],
  ],
  'dday-push': [[[0, 1, 2, 3, 4, 5, 6], 8, 0]],
  summaries: [],
};

const KST_OFFSET = 9 * 3_600_000;

/** 다음 예약 시각 (없으면 null) */
export function nextScheduledRun(job: SyncJobKey, now: Date = new Date()): Date | null {
  const rules = RULES[job];
  if (!rules.length) return null;
  const kstNow = new Date(now.getTime() + KST_OFFSET); // UTC 필드를 KST 로 읽음
  let best: number | null = null;
  for (let add = 0; add <= 7; add++) {
    const day = new Date(Date.UTC(kstNow.getUTCFullYear(), kstNow.getUTCMonth(), kstNow.getUTCDate() + add));
    for (const [dows, h, m] of rules) {
      if (!dows.includes(day.getUTCDay())) continue;
      const t = day.getTime() + (h * 60 + m) * 60_000 - KST_OFFSET;
      if (t > now.getTime() && (best === null || t < best)) best = t;
    }
    if (best !== null) break;
  }
  return best === null ? null : new Date(best);
}
