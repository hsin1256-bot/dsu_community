/**
 * 계정에 저장하는 개인 데이터의 항목과 검사 규칙 (서버·브라우저 공용).
 *
 * 로그인하지 않으면 이 데이터는 기기(localStorage)에만 있고,
 * 로그인하면 계정(user_app_data 표)에도 저장되어 다른 기기에서 이어집니다 (account-sync.ts).
 */

export const ACCOUNT_DATA_KEYS = ['bookmarks', 'schedules', 'alertSettings', 'keywords'] as const;
export type AccountDataKey = (typeof ACCOUNT_DATA_KEYS)[number];
export type AccountData = Partial<Record<AccountDataKey, unknown>>;

/** 각 항목이 들어 있는 localStorage 키와, 바뀌었을 때 화면들이 듣는 이벤트 */
export const ACCOUNT_DATA_STORAGE: Record<AccountDataKey, { storageKey: string; event: string }> = {
  bookmarks: { storageKey: 'dsu_bookmarked_notices', event: 'dsu_bookmarks_updated' },
  schedules: { storageKey: 'dsu_personal_schedules', event: 'dsu_personal_schedules_updated' },
  alertSettings: { storageKey: 'dsu_alert_settings', event: 'dsu_alert_settings_updated' },
  keywords: { storageKey: 'dsu_notice_keyword_alerts', event: 'dsu_keywords_updated' },
};

export const ACCOUNT_DATA_LIMITS = {
  bookmarks: 1000,
  schedules: 1000,
  scheduleBytes: 4000,
  keywords: 50,
  keywordLength: 30,
  alertSettingsBytes: 16000,
  totalBytes: 500_000,
};

const byteLength = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

function checkItem(key: AccountDataKey, value: unknown): string | null {
  const L = ACCOUNT_DATA_LIMITS;
  switch (key) {
    case 'bookmarks':
      if (!Array.isArray(value) || value.length > L.bookmarks) return '보관함 형식이 올바르지 않아요.';
      return value.every((id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id)) ? null : '보관함 형식이 올바르지 않아요.';
    case 'schedules':
      if (!Array.isArray(value) || value.length > L.schedules) return '일정 형식이 올바르지 않아요.';
      return value.every(
        (s) =>
          s && typeof s === 'object' && !Array.isArray(s) &&
          typeof (s as { id?: unknown }).id === 'string' &&
          /^personal-[\w-]{1,90}$/.test((s as { id: string }).id) &&
          byteLength(s) <= L.scheduleBytes,
      )
        ? null
        : '일정 형식이 올바르지 않아요.';
    case 'alertSettings':
      if (!value || typeof value !== 'object' || Array.isArray(value)) return '알림 설정 형식이 올바르지 않아요.';
      return byteLength(value) <= L.alertSettingsBytes ? null : '알림 설정이 너무 커요.';
    case 'keywords':
      if (!Array.isArray(value) || value.length > L.keywords) return '키워드 형식이 올바르지 않아요.';
      return value.every((k) => typeof k === 'string' && k.trim().length > 0 && k.length <= L.keywordLength)
        ? null
        : '키워드 형식이 올바르지 않아요.';
  }
}

/** 브라우저가 보낸 변경분 검사. 알 수 없는 항목이 있거나 형식이 틀리면 error */
export function parseAccountPatch(body: unknown): { patch: AccountData } | { error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: '요청 형식이 올바르지 않아요.' };
  const entries = Object.entries(body as Record<string, unknown>);
  if (!entries.length) return { error: '바뀐 항목이 없어요.' };
  const patch: AccountData = {};
  for (const [key, value] of entries) {
    if (!(ACCOUNT_DATA_KEYS as readonly string[]).includes(key)) return { error: '알 수 없는 항목이에요.' };
    const problem = checkItem(key as AccountDataKey, value);
    if (problem) return { error: problem };
    patch[key as AccountDataKey] = value;
  }
  if (byteLength(patch) > ACCOUNT_DATA_LIMITS.totalBytes) return { error: '저장할 데이터가 너무 많아요.' };
  return { patch };
}

/**
 * 처음 로그인한 기기에 있던 데이터(로그인 전 데이터)를 계정 데이터와 합침.
 *  - 보관함·일정: 둘 다 살림 (계정 쪽이 먼저, 같은 일정 id 면 계정 쪽)
 *  - 알림 설정·키워드: 계정에 이미 있으면 계정 것을 씀 (설정은 합치면 지운 기본 키워드가 되살아남)
 */
export function mergeGuestData(key: AccountDataKey, local: unknown, remote: unknown): unknown {
  if (remote === undefined) return local;
  if (local === undefined) return remote;
  if (key === 'bookmarks' && Array.isArray(local) && Array.isArray(remote)) {
    return [...remote, ...local.filter((id) => !remote.includes(id))].slice(0, ACCOUNT_DATA_LIMITS.bookmarks);
  }
  if (key === 'schedules' && Array.isArray(local) && Array.isArray(remote)) {
    const ids = new Set(remote.map((s) => s?.id));
    return [...remote, ...local.filter((s) => !ids.has(s?.id))].slice(0, ACCOUNT_DATA_LIMITS.schedules);
  }
  return remote;
}
