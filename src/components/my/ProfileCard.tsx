'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { UserRound, LogIn, LogOut, Pencil, Check, X, BadgeCheck, KeyRound } from 'lucide-react';
import { useCurrentUser, signOut, updateNickname } from '@/lib/use-current-user';

export default function ProfileCard() {
  const { user, loading } = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (loading) {
    return <section className="bg-white rounded-2xl border border-slate-100 p-4 h-[84px] animate-pulse" aria-busy="true" />;
  }

  if (!user.isAuthenticated) {
    return (
      <section className="bg-white rounded-2xl border border-slate-100 p-4 flex items-center gap-3">
        <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
          <UserRound className="w-6 h-6" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-slate-900">게스트</p>
          <p className="text-[11px] text-slate-400 leading-relaxed">로그인하면 학식 리뷰를 쓸 수 있고, 보관함·일정·알림 설정이 계정에 저장돼요.</p>
        </div>
        <Link
          href="/login?next=/my"
          className="inline-flex items-center gap-1 text-xs font-bold text-white bg-dongseo-700 hover:bg-dongseo-800 px-3 py-2 rounded-xl shrink-0"
        >
          <LogIn className="w-3.5 h-3.5" />
          로그인
        </Link>
      </section>
    );
  }

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await updateNickname(draft);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '닉네임을 저장하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-full bg-dongseo-50 text-dongseo-700 flex items-center justify-center shrink-0 text-lg font-extrabold">
          {user.nickname.slice(0, 1)}
        </div>
        <div className="flex-1 min-w-0">
          {editing ? (
            <div className="flex items-center gap-1">
              <input
                value={draft}
                maxLength={20}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="닉네임"
                className="flex-1 min-w-0 text-sm font-bold border border-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-dongseo-700"
                autoFocus
              />
              <button onClick={save} disabled={busy || !draft.trim()} className="p-1.5 text-dongseo-700 disabled:text-slate-300" aria-label="닉네임 저장">
                <Check className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setEditing(false);
                  setError('');
                }}
                className="p-1.5 text-slate-400"
                aria-label="취소"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <p className="text-sm font-bold text-slate-900 truncate">{user.nickname}</p>
              <button
                onClick={() => {
                  setDraft(user.nickname);
                  setEditing(true);
                }}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="닉네임 바꾸기"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
            <BadgeCheck className="w-3 h-3 text-dongseo-700 shrink-0" />
            {user.email}
          </p>
        </div>
        <button
          onClick={() => void signOut()}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-xl shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          로그아웃
        </button>
      </div>
      {error && <p className="text-[11px] text-red-600">{error}</p>}
      <Link
        href="/login?mode=reset&next=/my"
        className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 w-fit"
      >
        <KeyRound className="w-3 h-3" />
        비밀번호 변경
      </Link>
    </section>
  );
}
