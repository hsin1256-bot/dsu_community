'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  MessageSquareText,
  Flag,
  Star,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  LogIn,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import Header from '@/components/Header';
import { getCurrentAuthHeaders } from '@/lib/current-user';
import { useCurrentUser } from '@/lib/use-current-user';
import { USAGE_FEATURES } from '@/lib/usage';
import { SYNC_JOBS, SyncJobKey, nextScheduledRun } from '@/lib/sync-schedule';
import type { AdminOverview, ReportGroup, SyncRun } from '@/lib/db/admin';

const fmt = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-';

function ago(iso: string | null | undefined): string {
  if (!iso) return '기록 없음';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

function until(d: Date | null): string {
  if (!d) return '';
  const min = Math.round((d.getTime() - Date.now()) / 60000);
  if (min < 60) return `${min}분 후`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h}시간 ${min % 60}분 후` : `${Math.floor(h / 24)}일 후`;
}

const featureLabel = (f: string) => (USAGE_FEATURES as Record<string, string>)[f] || f;

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold text-slate-900">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function StatusBadge({ run }: { run?: SyncRun }) {
  if (!run) return <span className="text-[11px] font-bold text-slate-400">기록 없음</span>;
  return run.ok ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
      <CheckCircle2 className="w-3.5 h-3.5" /> 성공
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700">
      <XCircle className="w-3.5 h-3.5" /> 실패
    </span>
  );
}

/** 실행 요약 한 줄 */
function runSummary(run: SyncRun): string {
  const s = run.summary as Record<string, any>;
  if (run.job === 'notices') {
    const parts = [`새 공지 ${s.newCount ?? 0}`, `요약 ${s.summarized ?? 0}`];
    if (s.backlog?.picked) parts.push(`밀린 요약 ${s.backlog.processed}/${s.backlog.picked}`);
    if (typeof s.retention?.deleted === 'number' && s.retention.deleted > 0) parts.push(`오래된 공지 ${s.retention.deleted} 삭제`);
    return parts.join(' · ');
  }
  if (run.job === 'schedules') return (s.years || []).map((y: any) => `${y.year}년 ${y.saved}건`).join(' · ');
  if (run.job === 'gv-menu') return String(s.message || (s.updated ? '식단표 반영' : '변경 없음'));
  if (run.job === 'dday-push') return s.skipped ? `건너뜀: ${s.skipped}` : `보냄 ${s.sent ?? 0} / 실패 ${s.failed ?? 0}`;
  if (run.job === 'summaries') return `요약 ${s.processed ?? 0}/${s.picked ?? 0}`;
  return '';
}

function CrawlSection({ data }: { data: AdminOverview }) {
  const [showAll, setShowAll] = useState(false);
  const n = data.notices;
  const jobs = Object.keys(SYNC_JOBS) as SyncJobKey[];
  return (
    <Section title="크롤링 상태">
      {!data.trackingReady && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 flex gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
          실행 기록 표가 아직 없어요. SQL Editor 에서 마이그레이션 14(20261210000002)를 실행하면 이후 실행부터 기록돼요.
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {jobs.map((job) => {
          const run = data.sync.latestByJob[job];
          const next = nextScheduledRun(job);
          return (
            <li key={job} className="py-2.5 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-800">{SYNC_JOBS[job].label}</span>
                <StatusBadge run={run} />
              </div>
              <p className="text-[11px] text-slate-500">
                마지막 {run ? `${fmt(run.startedAt)} (${ago(run.startedAt)})` : '기록 없음'}
                {next && ` · 다음 ${fmt(next.toISOString())} (${until(next)})`}
              </p>
              <p className="text-[11px] text-slate-400">주기: {SYNC_JOBS[job].schedule}</p>
              {run && <p className="text-[11px] text-slate-600">{runSummary(run)}</p>}
              {run?.error && <p className="text-[11px] text-red-700 break-words">오류: {run.error}</p>}
            </li>
          );
        })}
      </ul>

      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-xl bg-slate-50 p-2.5">
          <p className="text-slate-400">저장된 공지</p>
          <p className="text-base font-extrabold text-slate-900 tabular-nums">{n.total}건</p>
          <p className="text-slate-500">
            {n.oldestDate ?? '-'} ~ {n.newestDate ?? '-'}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 p-2.5">
          <p className="text-slate-400">AI 요약</p>
          <p className="text-slate-700 font-semibold">
            완료 {n.byStatus.done ?? 0} · 짧은 글 {n.byStatus.fallback ?? 0}
          </p>
          <p className={(n.byStatus.pending ?? 0) + (n.byStatus.failed ?? 0) > 0 ? 'text-amber-700 font-semibold' : 'text-slate-500'}>
            대기 {n.byStatus.pending ?? 0} · 실패 {n.byStatus.failed ?? 0}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 p-2.5 col-span-2">
          <p className="text-slate-400">보관 기간</p>
          <p className="text-slate-700">
            게시일 기준 <b>{n.retentionMonths}개월</b>만 보관 · {n.retentionCutoff} 이전 공지는 공지 크롤링 때 자동 삭제
            {n.expiredWaiting > 0 && <span className="text-amber-700 font-semibold"> (삭제 대기 {n.expiredWaiting}건)</span>}
          </p>
          <p className="text-slate-500">마지막 공지 저장 {fmt(n.lastUpdatedAt)} · 글빌 식단표 {fmt(data.gvMenu.lastSyncedAt)}{data.gvMenu.period ? ` (${data.gvMenu.period})` : ''}</p>
        </div>
      </div>

      {data.sync.recent.length > 0 && (
        <div>
          <button onClick={() => setShowAll((v) => !v)} className="text-xs font-semibold text-slate-500 inline-flex items-center gap-1">
            최근 실행 기록 {data.sync.recent.length}건 {showAll ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showAll && (
            <ul className="mt-2 space-y-1.5">
              {data.sync.recent.map((r) => (
                <li key={r.id} className="text-[11px] flex gap-2">
                  <span className="w-20 shrink-0 text-slate-400 tabular-nums">{fmt(r.startedAt)}</span>
                  <span className={`w-3 shrink-0 ${r.ok ? 'text-emerald-600' : 'text-red-600'}`}>{r.ok ? '✓' : '✗'}</span>
                  <span className="min-w-0 text-slate-700">
                    <b>{SYNC_JOBS[r.job as SyncJobKey]?.label ?? r.job}</b> {runSummary(r)}
                    <span className="text-slate-400">
                      {' '}
                      · {Math.max(1, Math.round((new Date(r.finishedAt).getTime() - new Date(r.startedAt).getTime()) / 1000))}초 · {r.source}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Section>
  );
}

function ReportsSection({ onChanged }: { onChanged: () => void }) {
  const [groups, setGroups] = useState<ReportGroup[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/admin/reports', { headers: await getCurrentAuthHeaders(), cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || '신고를 불러오지 못했어요.');
      setGroups(data.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '신고를 불러오지 못했어요.');
      setGroups([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (reviewId: string, action: 'dismiss' | 'delete') => {
    if (action === 'delete' && !window.confirm('이 리뷰를 삭제할까요? 되돌릴 수 없어요.')) return;
    setBusy(reviewId);
    try {
      const res = await fetch('/api/admin/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getCurrentAuthHeaders()) },
        body: JSON.stringify({ reviewId, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || '처리하지 못했어요.');
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : '처리하지 못했어요.');
    } finally {
      setBusy(null);
    }
  };

  const pendingTotal = groups?.reduce((n, g) => n + g.pendingCount, 0) ?? 0;

  return (
    <Section
      title="신고 처리"
      right={groups && <span className="text-[11px] font-bold text-slate-500">대기 {pendingTotal}건 · 리뷰 {groups.length}개</span>}
    >
      {error && <p className="text-[11px] text-red-600">{error}</p>}
      {groups === null ? (
        <div className="h-16 bg-slate-50 rounded-xl animate-pulse" />
      ) : groups.length === 0 ? (
        <p className="text-xs text-slate-500">처리할 신고가 없어요.</p>
      ) : (
        <ul className="space-y-2">
          {groups.map((g) => (
            <li key={g.reviewId} className="rounded-xl border border-slate-100 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700">
                  <Flag className="w-3.5 h-3.5" /> 신고 {g.pendingCount}건
                </span>
                <span className="text-[11px] text-slate-400">마지막 {fmt(g.lastReportedAt)}</span>
              </div>
              {g.review ? (
                <>
                  <p className="text-[11px] text-slate-500">
                    {g.review.restaurant} · {g.review.menuName} · {g.review.nickname} · {g.review.date} · {'★'.repeat(g.review.rating)}
                  </p>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap break-words">{g.review.comment}</p>
                  {g.review.photoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.review.photoUrl} alt="리뷰 사진" className="w-20 h-20 object-cover rounded-lg border border-slate-100" />
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-400">이미 삭제된 리뷰</p>
              )}
              <p className="text-[11px] text-slate-500">사유: {g.reasons.join(' / ')}</p>
              <div className="flex gap-2 pt-1">
                <button
                  disabled={busy === g.reviewId}
                  onClick={() => act(g.reviewId, 'dismiss')}
                  className="flex-1 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold disabled:opacity-50"
                >
                  문제없음
                </button>
                <button
                  disabled={busy === g.reviewId || !g.review}
                  onClick={() => act(g.reviewId, 'delete')}
                  className="flex-1 py-2 rounded-lg bg-red-50 text-red-700 text-xs font-bold disabled:opacity-50 inline-flex items-center justify-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> 리뷰 삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function UsageSection({ data }: { data: AdminOverview }) {
  const [days, setDays] = useState<7 | 30>(7);
  const u = data.usage.find((x) => x.days === days)!;
  const max = Math.max(1, ...u.byFeature.map((f) => f.count));
  const total = u.byFeature.reduce((n, f) => n + f.count, 0);
  const dailyMax = Math.max(1, ...u.daily.map((d) => d.count));
  return (
    <Section
      title="자주 쓰는 기능"
      right={
        <div className="flex bg-slate-100 rounded-lg p-0.5" role="tablist" aria-label="기간">
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              role="tab"
              aria-selected={days === d}
              onClick={() => setDays(d)}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md ${days === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              {d}일
            </button>
          ))}
        </div>
      }
    >
      {total === 0 ? (
        <p className="text-xs text-slate-500">
          아직 집계가 없어요. {data.trackingReady ? '앱을 쓰면 화면을 열 때마다 기능별로 하루 횟수가 쌓여요.' : '마이그레이션 14를 실행하면 집계가 시작돼요.'}
        </p>
      ) : (
        <>
          <p className="text-[11px] text-slate-500">
            최근 {days}일 화면 열람 <b className="text-slate-800 tabular-nums">{total.toLocaleString()}</b>회 · 기능별 순위
          </p>
          <ul className="space-y-1.5" aria-label={`최근 ${days}일 기능별 이용 횟수`}>
            {u.byFeature.map((f) => (
              <li key={f.feature} className="flex items-center gap-2 text-xs" title={`${featureLabel(f.feature)}: ${f.count.toLocaleString()}회`}>
                <span className="w-20 shrink-0 text-slate-700 truncate">{featureLabel(f.feature)}</span>
                <span className="flex-1 h-3.5 bg-slate-50 rounded-r">
                  <span className="block h-full bg-dongseo-700 rounded-r" style={{ width: `${Math.max(2, (f.count / max) * 100)}%` }} />
                </span>
                <span className="w-12 shrink-0 text-right tabular-nums text-slate-600">{f.count.toLocaleString()}</span>
              </li>
            ))}
          </ul>
          <div>
            <p className="text-[11px] text-slate-400 mb-1">하루 전체 이용</p>
            <div className="flex items-end gap-[2px] h-12" aria-label="일별 이용 횟수">
              {u.daily.map((d) => (
                <span
                  key={d.day}
                  title={`${d.day}: ${d.count.toLocaleString()}회`}
                  className="flex-1 bg-dongseo-700/80 hover:bg-dongseo-700 rounded-t"
                  style={{ height: `${d.count ? Math.max(6, (d.count / dailyMax) * 100) : 2}%`, opacity: d.count ? 1 : 0.25 }}
                />
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 tabular-nums mt-0.5">
              <span>{u.daily[0]?.day.slice(5)}</span>
              <span>{u.daily[u.daily.length - 1]?.day.slice(5)}</span>
            </div>
          </div>
        </>
      )}
    </Section>
  );
}

const FEEDBACK_LABEL: Record<string, string> = { bug: '버그', feature: '기능 제안', data_error: '정보 오류', other: '기타' };

export default function AdminPage() {
  const { user, loading: userLoading } = useCurrentUser();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'forbidden' | 'error'>('loading');
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/admin/overview', { headers: await getCurrentAuthHeaders(), cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 || res.status === 401) return setState('forbidden');
      if (!res.ok || !json.success) throw new Error(json.error || '불러오지 못했어요.');
      setData(json.data);
      setState('ok');
    } catch (err) {
      setError(err instanceof Error ? err.message : '불러오지 못했어요.');
      setState('error');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!userLoading && user.isAuthenticated) void load();
  }, [userLoading, user.isAuthenticated, load]);

  const tiles = useMemo(
    () =>
      data
        ? [
            { label: '가입자', value: data.counts.users, icon: Users },
            { label: '리뷰', value: data.counts.reviews, icon: Star },
            { label: '대기 신고', value: data.counts.reportsPending, icon: Flag, warn: data.counts.reportsPending > 0 },
            { label: '새 문의', value: data.counts.feedbackNew, icon: MessageSquareText, warn: data.counts.feedbackNew > 0 },
          ]
        : [],
    [data]
  );

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col pb-24">
      <Header title="관리자" showBack />
      <div className="p-4 space-y-4">
        {userLoading ? null : !user.isAuthenticated ? (
          <section className="bg-white rounded-2xl border border-slate-100 p-6 text-center space-y-3">
            <p className="text-sm text-slate-600">관리자 계정으로 로그인해 주세요.</p>
            <Link href="/login?next=/admin" className="inline-flex items-center gap-1 text-xs font-bold text-white bg-dongseo-700 px-4 py-2 rounded-xl">
              <LogIn className="w-3.5 h-3.5" /> 로그인
            </Link>
          </section>
        ) : state === 'forbidden' ? (
          <section className="bg-white rounded-2xl border border-slate-100 p-6 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm text-slate-600">관리자만 볼 수 있는 화면이에요.</p>
          </section>
        ) : state === 'error' ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : !data ? (
          <div className="h-40 bg-white rounded-2xl border border-slate-100 animate-pulse" aria-busy="true" />
        ) : (
          <>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {fmt(data.generatedAt)} 기준
              </span>
              <button onClick={() => void load()} disabled={refreshing} className="inline-flex items-center gap-1 font-bold text-slate-600 disabled:opacity-50">
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> 새로 고침
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {tiles.map((t) => (
                <div key={t.label} className="bg-white rounded-xl border border-slate-100 p-2.5 text-center">
                  <t.icon className={`w-4 h-4 mx-auto ${t.warn ? 'text-red-600' : 'text-slate-400'}`} />
                  <p className="text-lg font-extrabold text-slate-900 tabular-nums leading-tight mt-1">{t.value.toLocaleString()}</p>
                  <p className="text-[10px] text-slate-500">{t.label}</p>
                </div>
              ))}
            </div>

            <CrawlSection data={data} />
            <ReportsSection onChanged={() => void load()} />
            <UsageSection data={data} />

            <Section title="최근 문의" right={<span className="text-[11px] text-slate-500">최근 7일 {data.counts.feedbackWeek}건</span>}>
              {data.feedback.length === 0 ? (
                <p className="text-xs text-slate-500">문의가 없어요.</p>
              ) : (
                <ul className="space-y-2">
                  {data.feedback.map((f) => (
                    <li key={f.id} className="text-xs border-b border-slate-100 last:border-0 pb-2 last:pb-0">
                      <p className="text-[11px] text-slate-400">
                        {FEEDBACK_LABEL[f.category] || f.category} · {fmt(f.createdAt)} · {f.status === 'new' ? '새 문의' : f.status}
                      </p>
                      <p className="text-slate-700 whitespace-pre-wrap break-words line-clamp-3">{f.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </>
        )}
      </div>
    </main>
  );
}
