import { getSupabaseAdmin } from '@/lib/supabase-client';
import { todayKST } from '@/lib/date-kst';
import { noticeRetentionCutoff, NOTICE_RETENTION_MONTHS } from '@/lib/retention';
import type { UsageFeature } from '@/lib/usage';

/**
 * 관리자 대시보드 데이터 (서버 전용, service role).
 * 표: sync_runs · usage_daily (마이그레이션 20261210000002), review_reports, meal_reviews, notices, feedback
 */

export type SyncJob = 'notices' | 'schedules' | 'dday-push' | 'summaries' | 'gv-menu';
export type SyncSource = 'actions' | 'api' | 'local';

export interface SyncRun {
  id: number;
  job: string;
  source: SyncSource;
  startedAt: string;
  finishedAt: string;
  ok: boolean;
  summary: Record<string, unknown>;
  error: string | null;
}

/** 동기화 실행 기록 남기기. 기록 실패는 동기화 결과에 영향을 주지 않음 */
export async function recordSyncRun(run: {
  job: SyncJob;
  source: SyncSource;
  startedAt: Date;
  ok: boolean;
  summary?: Record<string, unknown>;
  error?: string | null;
}): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) return;
  const { error } = await admin.from('sync_runs').insert({
    job: run.job,
    source: run.source,
    started_at: run.startedAt.toISOString(),
    ok: run.ok,
    summary: run.summary ?? {},
    error: run.error ? run.error.slice(0, 2000) : null,
  });
  if (error) console.warn('[sync_runs] 기록 실패:', error.message);
}

/** 기능 이용 1회 더하기 (실패해도 조용히 넘어감) */
export async function trackUsage(feature: UsageFeature): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) return;
  const { error } = await admin.rpc('track_usage', { p_feature: feature });
  if (error && process.env.NODE_ENV !== 'production') console.warn('[usage] 기록 실패:', error.message);
}

/** 보관 기간(6개월)이 지난 공지 삭제. 지운 개수 반환 */
export async function deleteExpiredNotices(now: Date = new Date()): Promise<{ cutoff: string; deleted: number }> {
  const admin = getSupabaseAdmin();
  const cutoff = noticeRetentionCutoff(now);
  if (!admin) return { cutoff, deleted: 0 };
  const { data, error } = await admin.from('notices').delete().lt('date', cutoff).select('id');
  if (error) throw new Error(`오래된 공지 삭제 실패: ${error.message}`);
  return { cutoff, deleted: data?.length ?? 0 };
}

const fromRun = (r: Record<string, unknown>): SyncRun => ({
  id: Number(r.id),
  job: String(r.job),
  source: r.source as SyncSource,
  startedAt: String(r.started_at),
  finishedAt: String(r.finished_at),
  ok: Boolean(r.ok),
  summary: (r.summary as Record<string, unknown>) || {},
  error: (r.error as string | null) ?? null,
});

export interface AdminOverview {
  generatedAt: string;
  /** 마이그레이션 14 가 적용되어 실행 기록·이용 집계를 쓸 수 있는지 */
  trackingReady: boolean;
  sync: {
    recent: SyncRun[];
    latestByJob: Record<string, SyncRun | undefined>;
  };
  notices: {
    total: number;
    oldestDate: string | null;
    newestDate: string | null;
    lastUpdatedAt: string | null;
    byStatus: Record<string, number>;
    retentionMonths: number;
    retentionCutoff: string;
    expiredWaiting: number;
  };
  gvMenu: { lastSyncedAt: string | null; period: string | null };
  counts: { users: number; reviews: number; reportsPending: number; feedbackNew: number; feedbackWeek: number };
  usage: { days: number; byFeature: { feature: string; count: number }[]; daily: { day: string; count: number }[] }[];
  feedback: { id: string; category: string; message: string; createdAt: string; status: string }[];
}

async function count(table: string, filter?: (q: any) => any): Promise<number> {
  const admin = getSupabaseAdmin()!;
  let q = admin.from(table).select('*', { count: 'exact', head: true });
  if (filter) q = filter(q);
  const { count: c } = await q;
  return c ?? 0;
}

function daysAgoKST(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return todayKST(d);
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('SUPABASE_SERVICE_ROLE_KEY 가 없어 관리자 정보를 불러올 수 없습니다.');
  const cutoff = noticeRetentionCutoff();

  const [runsRes, usageRes, oldest, newest, updated, gv, users, fb] = await Promise.all([
    admin.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(60),
    admin.from('usage_daily').select('day,feature,count').gte('day', daysAgoKST(29)),
    admin.from('notices').select('date').order('date', { ascending: true }).limit(1),
    admin.from('notices').select('date').order('date', { ascending: false }).limit(1),
    admin.from('notices').select('updated_at').order('updated_at', { ascending: false }).limit(1),
    admin.from('cafeteria_sync_state').select('*').limit(1),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    admin.from('feedback').select('id,category,message,created_at,status').order('created_at', { ascending: false }).limit(5),
  ]);

  const trackingReady = !runsRes.error && !usageRes.error;
  const recent = runsRes.error ? [] : (runsRes.data || []).map(fromRun);
  const latestByJob: Record<string, SyncRun | undefined> = {};
  for (const r of recent) latestByJob[r.job] ??= r;

  const statuses = ['done', 'fallback', 'pending', 'failed'];
  const statusCounts = await Promise.all(statuses.map((s) => count('notices', (q) => q.eq('ai_status', s))));
  const byStatus = Object.fromEntries(statuses.map((s, i) => [s, statusCounts[i]]));

  const [total, expiredWaiting, reviews, reportsPending, feedbackNew, feedbackWeek] = await Promise.all([
    count('notices'),
    count('notices', (q) => q.lt('date', cutoff)),
    count('meal_reviews'),
    count('review_reports', (q) => q.eq('status', 'pending')),
    count('feedback', (q) => q.eq('status', 'new')),
    count('feedback', (q) => q.gte('created_at', new Date(Date.now() - 7 * 86_400_000).toISOString())),
  ]);

  const usageRows = usageRes.error ? [] : (usageRes.data as { day: string; feature: string; count: number }[]);
  const usage = [7, 30].map((days) => {
    const from = daysAgoKST(days - 1);
    const rows = usageRows.filter((r) => r.day >= from);
    const byFeatureMap = new Map<string, number>();
    const dailyMap = new Map<string, number>();
    for (const r of rows) {
      byFeatureMap.set(r.feature, (byFeatureMap.get(r.feature) || 0) + r.count);
      dailyMap.set(r.day, (dailyMap.get(r.day) || 0) + r.count);
    }
    const daily: { day: string; count: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const day = daysAgoKST(i);
      daily.push({ day, count: dailyMap.get(day) || 0 });
    }
    return {
      days,
      byFeature: Array.from(byFeatureMap, ([feature, c]) => ({ feature, count: c })).sort((a, b) => b.count - a.count),
      daily,
    };
  });

  const gvRow = (gv.data?.[0] || null) as Record<string, unknown> | null;

  return {
    generatedAt: new Date().toISOString(),
    trackingReady,
    sync: { recent, latestByJob },
    notices: {
      total,
      oldestDate: (oldest.data?.[0]?.date as string) ?? null,
      newestDate: (newest.data?.[0]?.date as string) ?? null,
      lastUpdatedAt: (updated.data?.[0]?.updated_at as string) ?? null,
      byStatus,
      retentionMonths: NOTICE_RETENTION_MONTHS,
      retentionCutoff: cutoff,
      expiredWaiting,
    },
    gvMenu: {
      lastSyncedAt: (gvRow?.updated_at as string) || (gvRow?.last_synced_at as string) || null,
      period: (gvRow?.period as string) || null,
    },
    counts: { users: users.data?.users?.length ?? 0, reviews, reportsPending, feedbackNew, feedbackWeek },
    usage,
    feedback: (fb.data || []).map((f) => ({
      id: String(f.id),
      category: String(f.category),
      message: String(f.message),
      createdAt: String(f.created_at),
      status: String(f.status),
    })),
  };
}

// ── 신고 ──

export interface ReportGroup {
  reviewId: string;
  review: { nickname: string; comment: string; rating: number; restaurant: string; menuName: string; date: string; photoUrl: string | null } | null;
  pendingCount: number;
  totalCount: number;
  reasons: string[];
  lastReportedAt: string;
}

/** 리뷰별로 묶은 신고 목록 (처리 대기 신고가 있는 리뷰, 신고 많은 순) */
export async function getReportGroups(status: 'pending' | 'all' = 'pending'): Promise<ReportGroup[]> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('SUPABASE_SERVICE_ROLE_KEY 가 없어 신고를 불러올 수 없습니다.');
  let q = admin.from('review_reports').select('review_id,reason,status,created_at').order('created_at', { ascending: false }).limit(1000);
  if (status === 'pending') q = q.eq('status', 'pending');
  const { data, error } = await q;
  if (error) throw new Error('신고를 불러오지 못했습니다.');

  const groups = new Map<string, ReportGroup>();
  for (const r of data || []) {
    const g: ReportGroup = groups.get(r.review_id) || {
      reviewId: r.review_id,
      review: null,
      pendingCount: 0,
      totalCount: 0,
      reasons: [] as string[],
      lastReportedAt: r.created_at,
    };
    g.totalCount++;
    if (r.status === 'pending') g.pendingCount++;
    if (g.reasons.length < 5 && !g.reasons.includes(r.reason)) g.reasons.push(r.reason);
    groups.set(r.review_id, g);
  }
  const ids = Array.from(groups.keys());
  if (ids.length) {
    const { data: reviews } = await admin
      .from('meal_reviews')
      .select('id,nickname,comment,rating,restaurant,menu_name,date,photo_url')
      .in('id', ids);
    for (const rv of reviews || []) {
      const g = groups.get(rv.id);
      if (g)
        g.review = {
          nickname: rv.nickname,
          comment: rv.comment,
          rating: rv.rating,
          restaurant: rv.restaurant,
          menuName: rv.menu_name,
          date: rv.date,
          photoUrl: rv.photo_url,
        };
    }
  }
  return Array.from(groups.values()).sort((a, b) => b.pendingCount - a.pendingCount || b.lastReportedAt.localeCompare(a.lastReportedAt));
}

/** 신고 처리: dismiss = 문제없음(신고만 종료), delete = 리뷰 삭제(신고도 함께 삭제됨) */
export async function resolveReports(reviewId: string, action: 'dismiss' | 'delete'): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('SUPABASE_SERVICE_ROLE_KEY 가 없어 처리할 수 없습니다.');
  if (action === 'dismiss') {
    const { error } = await admin.from('review_reports').update({ status: 'dismissed' }).eq('review_id', reviewId).eq('status', 'pending');
    if (error) throw new Error('신고를 처리하지 못했습니다.');
    return;
  }
  const { data: rv } = await admin.from('meal_reviews').select('photo_url').eq('id', reviewId).maybeSingle();
  const { error } = await admin.from('meal_reviews').delete().eq('id', reviewId);
  if (error) throw new Error('리뷰를 삭제하지 못했습니다.');
  // 리뷰 사진도 지움 (실패해도 리뷰 삭제는 완료)
  const path = typeof rv?.photo_url === 'string' ? rv.photo_url.split('/review-photos/')[1] : undefined;
  if (path) await admin.storage.from('review-photos').remove([decodeURIComponent(path.split('?')[0])]).catch(() => {});
}
