/**
 * 관리자 대시보드의 "자주 쓰는 기능" 집계용 기능 이름.
 * 화면 주소 → 기능 이름으로 바꿔 하루 횟수만 셉니다 (누가 썼는지는 남기지 않음).
 */
export const USAGE_FEATURES = {
  home: '홈',
  notices: '공지 목록',
  notice_detail: '공지 상세',
  schedule: '캘린더',
  cafeteria: '학식',
  bus: '마을버스',
  bookmarks: '보관함',
  alerts: '알림함',
  my: '마이',
  my_reviews: '내 리뷰',
  notification_settings: '알림 설정',
  feedback: '문의',
  login: '로그인',
  review_write: '리뷰 작성',
} as const;

export type UsageFeature = keyof typeof USAGE_FEATURES;

export function isUsageFeature(v: unknown): v is UsageFeature {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(USAGE_FEATURES, v);
}

/** 화면 주소 → 기능 이름 (집계하지 않을 화면은 null) */
export function featureForPath(pathname: string): UsageFeature | null {
  if (pathname === '/') return 'home';
  if (pathname === '/notices') return 'notices';
  if (/^\/notices\/[^/]+$/.test(pathname)) return 'notice_detail';
  if (pathname.startsWith('/schedule')) return 'schedule';
  if (pathname.startsWith('/cafeteria')) return 'cafeteria';
  if (pathname.startsWith('/bus')) return 'bus';
  if (pathname.startsWith('/bookmarks')) return 'bookmarks';
  if (pathname.startsWith('/alerts')) return 'alerts';
  if (pathname === '/my') return 'my';
  if (pathname.startsWith('/my/reviews')) return 'my_reviews';
  if (pathname.startsWith('/my/notifications')) return 'notification_settings';
  if (pathname.startsWith('/my/feedback')) return 'feedback';
  if (pathname.startsWith('/login')) return 'login';
  return null;
}
