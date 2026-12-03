'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, KeyRound, AlertCircle, CheckCircle2, UserRound } from 'lucide-react';
import Header from '@/components/Header';
import { supabase } from '@/lib/supabase-client';
import { ALLOWED_EMAIL_DOMAIN, toSchoolEmail } from '@/lib/auth-domain';
import { useCurrentUser, updateNickname } from '@/lib/use-current-user';

type Step = 'email' | 'code' | 'nickname';

const RESEND_SECONDS = 60;

/** 로그인 후 돌아갈 주소: 앱 안의 경로만 허용 (외부 주소로 보내는 것 차단) */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/my';
}

/** Supabase Auth 오류를 이용자가 이해할 수 있는 문장으로 */
function toMessage(err: { message?: string; status?: number } | null | undefined, fallback: string): string {
  const msg = err?.message || '';
  if (err?.status === 429 || /rate limit|only request this after/i.test(msg)) {
    const sec = msg.match(/after (\d+) seconds?/)?.[1];
    return sec ? `요청이 너무 잦아요. ${sec}초 뒤에 다시 시도해 주세요.` : '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.';
  }
  if (/expired|invalid/i.test(msg)) return '인증 코드가 틀렸거나 만료됐어요. 메일의 코드를 다시 확인해 주세요.';
  if (/signups? not allowed/i.test(msg)) return '지금은 새 계정을 만들 수 없어요. 운영팀에 문의해 주세요.';
  if (/database error saving new user/i.test(msg)) return `@${ALLOWED_EMAIL_DOMAIN} 메일만 가입할 수 있어요.`;
  return fallback;
}

function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const { user, loading: userLoading } = useCurrentUser();

  const [step, setStep] = useState<Step>('email');
  const [emailId, setEmailId] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // 이미 로그인된 상태로 들어오면 바로 돌려보냄 (닉네임 단계 진행 중은 제외)
  useEffect(() => {
    if (!userLoading && user.isAuthenticated && step === 'email') router.replace(next);
  }, [userLoading, user.isAuthenticated, step, next, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const sendCode = async (target: string) => {
    if (!supabase) {
      setError('로그인 서버에 연결할 수 없어요.');
      return false;
    }
    setBusy(true);
    setError('');
    setInfo('');
    const { error: err } = await supabase.auth.signInWithOtp({
      email: target,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (err) {
      setError(toMessage(err, '인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.'));
      return false;
    }
    setCooldown(RESEND_SECONDS);
    return true;
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = toSchoolEmail(emailId);
    if (!target) {
      setError('학교 메일 아이디를 확인해 주세요. (영문, 숫자, . _ - 만 가능)');
      return;
    }
    if (await sendCode(target)) {
      setEmail(target);
      setCode('');
      setStep('code');
    }
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) {
      setError('메일로 받은 숫자 코드를 입력해 주세요.');
      return;
    }
    if (!supabase) return;
    setBusy(true);
    setError('');
    const { data, error: err } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    setBusy(false);
    if (err || !data.user) {
      setError(toMessage(err, '로그인하지 못했어요. 다시 시도해 주세요.'));
      return;
    }
    const existing = data.user.user_metadata?.nickname;
    if (typeof existing === 'string' && existing.trim()) {
      router.replace(next);
    } else {
      setNickname(email.split('@')[0]);
      setStep('nickname');
    }
  };

  const handleNicknameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await updateNickname(nickname);
      router.replace(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : '닉네임을 저장하지 못했어요.');
      setBusy(false);
    }
  };

  const inputBox =
    'flex items-center bg-white border border-slate-200 rounded-xl px-3 py-3 focus-within:ring-2 focus-within:ring-dongseo-700 focus-within:border-transparent';
  const primaryBtn =
    'w-full py-3 bg-dongseo-700 hover:bg-dongseo-800 disabled:opacity-60 text-white font-bold rounded-xl transition text-sm';

  return (
    <div className="p-4 space-y-5">
      <section className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-slate-900">
            {step === 'email' && '학교 메일로 로그인'}
            {step === 'code' && '인증 코드 입력'}
            {step === 'nickname' && '닉네임 정하기'}
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            {step === 'email' && `@${ALLOWED_EMAIL_DOMAIN} 메일로 인증 코드를 보내 드려요. 비밀번호는 필요 없어요.`}
            {step === 'code' && (
              <>
                <span className="font-semibold text-slate-700">{email}</span>로 보낸 메일의 숫자 코드를 입력해 주세요.
                메일이 안 보이면 스팸함도 확인해 주세요.
              </>
            )}
            {step === 'nickname' && '리뷰에 표시될 이름이에요. 나중에 마이 탭에서 바꿀 수 있어요.'}
          </p>
        </div>

        {error && (
          <div role="alert" className="p-2.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
            <span>{error}</span>
          </div>
        )}
        {info && (
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2 text-xs text-emerald-700">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-px" />
            <span>{info}</span>
          </div>
        )}

        {step === 'email' && (
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            <label className="block">
              <span className="sr-only">학교 메일 아이디</span>
              <div className={inputBox}>
                <Mail className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="학교 메일 아이디"
                  value={emailId}
                  onChange={(e) => setEmailId(e.target.value)}
                  className="flex-1 min-w-0 text-sm bg-transparent focus:outline-none text-slate-800 placeholder-slate-400"
                />
                <span className="text-sm text-slate-500 shrink-0">@{ALLOWED_EMAIL_DOMAIN}</span>
              </div>
            </label>
            <button type="submit" disabled={busy || !emailId.trim()} className={primaryBtn}>
              {busy ? '보내는 중...' : '인증 코드 받기'}
            </button>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={handleCodeSubmit} className="space-y-3">
            <label className="block">
              <span className="sr-only">인증 코드</span>
              <div className={inputBox}>
                <KeyRound className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  placeholder="숫자 코드"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))}
                  className="flex-1 min-w-0 text-base tracking-[0.3em] bg-transparent focus:outline-none text-slate-800 placeholder-slate-400 placeholder:tracking-normal"
                  autoFocus
                />
              </div>
            </label>
            <button type="submit" disabled={busy || code.length < 6} className={primaryBtn}>
              {busy ? '확인 중...' : '로그인'}
            </button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setError('');
                  setInfo('');
                }}
                className="text-slate-500 hover:text-slate-800 py-1"
              >
                메일 주소 바꾸기
              </button>
              <button
                type="button"
                disabled={busy || cooldown > 0}
                onClick={async () => {
                  if (await sendCode(email)) setInfo('인증 코드를 다시 보냈어요.');
                }}
                className="text-dongseo-700 font-semibold disabled:text-slate-400 py-1"
              >
                {cooldown > 0 ? `다시 보내기 (${cooldown}초)` : '코드 다시 보내기'}
              </button>
            </div>
          </form>
        )}

        {step === 'nickname' && (
          <form onSubmit={handleNicknameSubmit} className="space-y-3">
            <label className="block">
              <span className="sr-only">닉네임</span>
              <div className={inputBox}>
                <UserRound className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  maxLength={20}
                  placeholder="닉네임 (20자 이하)"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="flex-1 min-w-0 text-sm bg-transparent focus:outline-none text-slate-800 placeholder-slate-400"
                  autoFocus
                />
              </div>
            </label>
            <button type="submit" disabled={busy || !nickname.trim()} className={primaryBtn}>
              {busy ? '저장 중...' : '시작하기'}
            </button>
            <button type="button" onClick={() => router.replace(next)} className="w-full text-xs text-slate-500 py-1">
              나중에 하기
            </button>
          </form>
        )}
      </section>

      <p className="text-[11px] text-slate-400 leading-relaxed px-1">
        로그인하면 학식 리뷰 작성, 본인 리뷰 삭제를 할 수 있어요. 보관함과 알림 설정은 로그인과 상관없이 이 기기에 저장돼요.
        학교 메일 주소는 본인 확인에만 쓰이고 다른 이용자에게 보이지 않아요.
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-slate-50 flex flex-col pb-24">
      <Header title="로그인" showBack />
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
