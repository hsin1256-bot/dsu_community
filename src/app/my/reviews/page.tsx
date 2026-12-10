'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Star, Pencil, Trash2, MessageSquareText, LogIn, AlertCircle } from 'lucide-react';
import Header from '@/components/Header';
import { MealReview } from '@/types';
import { getCurrentAuthHeaders } from '@/lib/current-user';
import { useCurrentUser } from '@/lib/use-current-user';

function Stars({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`별점 ${value}점`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          onClick={() => onChange?.(n)}
          aria-label={onChange ? `${n}점` : undefined}
          className={onChange ? 'p-0.5' : 'cursor-default'}
        >
          <Star className={`w-4 h-4 ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
        </button>
      ))}
    </div>
  );
}

function ReviewItem({ review, onChanged }: { review: MealReview; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(review.rating);
  const [comment, setComment] = useState(review.comment);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const call = async (method: 'PATCH' | 'DELETE', body: object) => {
    setBusy(true);
    setError('');
    try {
      const url = method === 'DELETE' ? `/api/cafeteria/reviews?reviewId=${encodeURIComponent(review.id)}` : '/api/cafeteria/reviews';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...(await getCurrentAuthHeaders()) },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || '처리하지 못했어요.');
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : '처리하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="bg-white rounded-2xl border border-slate-100 p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate">{review.menuName || '메뉴'}</p>
          <p className="text-[11px] text-slate-400">
            {review.restaurant} · {review.date}
          </p>
        </div>
        {!editing && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setEditing(true)}
              className="p-1.5 text-slate-400 hover:text-slate-700"
              aria-label="리뷰 수정"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              onClick={() => window.confirm('이 리뷰를 삭제할까요?') && call('DELETE', {})}
              disabled={busy}
              className="p-1.5 text-slate-400 hover:text-red-600"
              aria-label="리뷰 삭제"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {editing ? (
        <div className="space-y-2">
          <Stars value={rating} onChange={setRating} />
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={500}
            rows={3}
            aria-label="리뷰 내용"
            className="w-full text-sm border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-2 focus:ring-dongseo-700"
          />
          <div className="flex gap-2">
            <button
              onClick={() => call('PATCH', { reviewId: review.id, rating, comment })}
              disabled={busy || comment.trim().length < 2}
              className="flex-1 py-2 bg-dongseo-700 text-white text-xs font-bold rounded-xl disabled:opacity-60"
            >
              {busy ? '저장 중...' : '저장'}
            </button>
            <button
              onClick={() => {
                setEditing(false);
                setRating(review.rating);
                setComment(review.comment);
                setError('');
              }}
              className="flex-1 py-2 bg-slate-100 text-slate-600 text-xs font-bold rounded-xl"
            >
              취소
            </button>
          </div>
        </div>
      ) : (
        <>
          <Stars value={review.rating} />
          <p className="text-sm text-slate-700 whitespace-pre-wrap break-words">{review.comment}</p>
          {review.photoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={review.photoUrl} alt="리뷰 사진" className="w-24 h-24 object-cover rounded-xl border border-slate-100" />
          )}
          <p className="text-[11px] text-slate-400">작성자 표시: {review.nickname || review.studentEmailMasked}</p>
        </>
      )}
      {error && (
        <p role="alert" className="text-[11px] text-red-600 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          {error}
        </p>
      )}
    </li>
  );
}

export default function MyReviewsPage() {
  const { user, loading: userLoading } = useCurrentUser();
  const [reviews, setReviews] = useState<MealReview[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/my/reviews', { headers: await getCurrentAuthHeaders(), cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || '내 리뷰를 불러오지 못했어요.');
      setReviews(data.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '내 리뷰를 불러오지 못했어요.');
      setReviews([]);
    }
  }, []);

  useEffect(() => {
    if (!userLoading && user.isAuthenticated) void load();
  }, [userLoading, user.isAuthenticated, load]);

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col pb-24">
      <Header title="내 리뷰" showBack />
      <div className="p-4 space-y-3">
        {userLoading ? null : !user.isAuthenticated ? (
          <section className="bg-white rounded-2xl border border-slate-100 p-6 text-center space-y-3">
            <p className="text-sm text-slate-600">로그인하면 내가 쓴 학식 리뷰를 볼 수 있어요.</p>
            <Link
              href="/login?next=/my/reviews"
              className="inline-flex items-center gap-1 text-xs font-bold text-white bg-dongseo-700 px-4 py-2 rounded-xl"
            >
              <LogIn className="w-3.5 h-3.5" />
              로그인
            </Link>
          </section>
        ) : reviews === null ? (
          <div className="h-32 bg-white rounded-2xl border border-slate-100 animate-pulse" aria-busy="true" />
        ) : (
          <>
            {error && (
              <p role="alert" className="text-xs text-red-600">
                {error}
              </p>
            )}
            <p className="text-xs text-slate-500 px-1">
              모두 {reviews.length}개 · 닉네임을 바꿔도 이미 쓴 리뷰의 작성자 표시는 그대로예요.
            </p>
            {reviews.length === 0 ? (
              <section className="bg-white rounded-2xl border border-slate-100 p-6 text-center space-y-2">
                <MessageSquareText className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm text-slate-500">아직 쓴 리뷰가 없어요.</p>
                <Link href="/cafeteria" className="text-xs font-bold text-dongseo-700">
                  학식 보러 가기
                </Link>
              </section>
            ) : (
              <ul className="space-y-3">
                {reviews.map((r) => (
                  <ReviewItem key={r.id} review={r} onChanged={load} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}
