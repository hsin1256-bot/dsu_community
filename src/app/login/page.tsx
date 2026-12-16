'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, KeyRound, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, UserRound } from 'lucide-react';
import Header from '@/components/Header';
import { supabase } from '@/lib/supabase-client';
import { ALLOWED_EMAIL_DOMAIN, toSchoolEmail, checkPassword, PASSWORD_RULE } from '@/lib/auth-domain';
import { useCurrentUser } from '@/lib/use-current-user';
import { checkNickname, isNicknameAvailable, NICKNAME_RULE, NICKNAME_TAKEN_MESSAGE } from '@/lib/nickname';

/**
 * 로그인 = 학교 메일 + 비밀번호
 * 회원가입 = 메일·닉네임·비밀번호 입력 → 메일로 받은 인증 코드 확인 (처음 한 번만)
 * 비밀번호 찾기 = 메일로 받은 인증 코드 확인 → 새 비밀번호
 */
type Mode = 'login' | 'signup' | 'verify' | 'reset' | 'reset-code';

const RESEND_SECONDS = 60;

/** 로그인 후 돌아갈 주소: 앱 안의 경로만 허용 (외부 주소로 보내는 것 차단) */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/my';
}

/** Supabase Auth 오류를 이용자가 이해할 수 있는 문장으로 */
function toMessage(err: { message?: string; status?: number; code?: string } | null | undefined, fallback: string): string {
  const msg = err?.message || '';
  if (err?.status === 429 || /rate limit|only request this after/i.test(msg)) {
    const sec = msg.match(/after (\d+) seconds?/)?.[1];
    return sec ? `요청이 너무 잦아요. ${sec}초 뒤에 다시 시도해 주세요.` : '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.';
  }
  if (/invalid login credentials/i.test(msg)) return '메일 또는 비밀번호가 맞지 않아요.';
  if (/user already registered/i.test(msg)) return '이미 가입된 메일이에요. 로그인해 주세요.';
  if (/weak|pwned|leaked/i.test(msg) || err?.code === 'weak_password') return '너무 쉬운 비밀번호예요. 다른 비밀번호를 써 주세요.';
  if (/password should be|password.*(at least|characters)/i.test(msg)) return `비밀번호는 ${PASSWORD_RULE}`;
  if (/same.*password|different from the old/i.test(msg)) return '지금 쓰는 비밀번호와 다른 비밀번호를 써 주세요.';
  if (/expired|invalid|otp/i.test(msg)) return '인증 코드가 틀렸거나 만료됐어요. 메일의 코드를 다시 확인해 주세요.';
  if (/signups? not allowed/i.test(msg)) return '지금은 새 계정을 만들 수 없어요. 운영팀에 문의해 주세요.';
  if (/database error saving new user/i.test(msg)) return `@${ALLOWED_EMAIL_DOMAIN} 메일만 가입할 수 있어요.`;
  return fallback;
}

const TITLES: Record<Mode, string> = {
  login: '로그인',
  signup: '회원가입',
  verify: '메일 인증',
  reset: '비밀번호 찾기',
  'reset-code': '새 비밀번호 설정',
};

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const { user, loading: userLoading } = useCurrentUser();

  const [mode, setMode] = useState<Mode>(() => (params.get('mode') === 'reset' ? 'reset' : params.get('mode') === 'signup' ? 'signup' : 'login'));
  const [emailId, setEmailId] = useState('');
  const [email, setEmail] = useState(''); // 코드를 보낸 주소
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [nickname, setNickname] = useState('');
  /** 닉네임 칸을 벗어날 때 확인한 결과: null = 아직/확인 불가 */
  const [nicknameFree, setNicknameFree] = useState<boolean | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // 이미 로그인된 상태로 로그인·회원가입 화면에 오면 돌려보냄 (비밀번호 변경은 허용)
  useEffect(() => {
    if (!userLoading && user.isAuthenticated && (mode === 'login' || mode === 'signup') && !busy) router.replace(next);
  }, [userLoading, user.isAuthenticated, mode, busy, next, router]);

  // 로그인한 채로 비밀번호를 바꾸러 오면 내 메일을 미리 채움
  useEffect(() => {
    if (user.isAuthenticated && user.email && !emailId) setEmailId(user.email.split('@')[0]);
  }, [user.isAuthenticated, user.email, emailId]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const go = (m: Mode) => {
    setMode(m);
    setError('');
    setInfo('');
    setCode('');
    setPassword('');
    setPassword2('');
  };

  /** 공통: 요청 실행 + busy/에러 처리 */
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (!supabase) {
      setError('로그인 서버에 연결할 수 없어요.');
      return undefined;
    }
    setBusy(true);
    setError('');
    setInfo('');
    try {
      return await fn();
    } finally {
      setBusy(false);
    }
  };

  const schoolEmailOrError = (): string | null => {
    const target = toSchoolEmail(emailId);
    if (!target) setError('학교 메일 아이디를 확인해 주세요. (영문, 숫자, . _ - 만 가능)');
    return target;
  };

  const passwordsOrError = (): boolean => {
    const problem = checkPassword(password);
    if (problem) {
      setError(problem);
      return false;
    }
    if (password !== password2) {
      setError('비밀번호 확인이 일치하지 않아요.');
      return false;
    }
    return true;
  };

  // ── 로그인 ──
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = schoolEmailOrError();
    if (!target || !password) return;
    await run(async () => {
      const { error: err } = await supabase!.auth.signInWithPassword({ email: target, password });
      if (!err) {
        router.replace(next);
        return;
      }
      if (/email not confirmed/i.test(err.message)) {
        // 가입은 했지만 메일 인증을 안 끝낸 경우 → 코드를 다시 보내고 인증 화면으로
        const { error: resendErr } = await supabase!.auth.resend({ type: 'signup', email: target });
        setEmail(target);
        setMode('verify');
        setCode('');
        if (resendErr) setError(toMessage(resendErr, '인증 메일을 보내지 못했어요.'));
        else {
          setCooldown(RESEND_SECONDS);
          setInfo('메일 인증이 아직 안 됐어요. 인증 코드를 다시 보냈어요.');
        }
        return;
      }
      setError(toMessage(err, '로그인하지 못했어요. 잠시 후 다시 시도해 주세요.'));
    });
  };

  // ── 회원가입: 정보 입력 → 인증 코드 발송 ──
  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = schoolEmailOrError();
    if (!target) return;
    const nick = nickname.trim();
    const nickProblem = checkNickname(nick);
    if (nickProblem) {
      setError(nickProblem);
      return;
    }
    if (!passwordsOrError()) return;
    await run(async () => {
      if ((await isNicknameAvailable(nick)) === false) {
        setNicknameFree(false);
        setError(NICKNAME_TAKEN_MESSAGE);
        return;
      }
      const { data, error: err } = await supabase!.auth.signUp({ email: target, password, options: { data: { nickname: nick } } });
      if (err) {
        // 확인과 가입 사이에 다른 사람이 같은 닉네임을 가져간 경우 DB 가 거부함
        if (/database error/i.test(err.message) && (await isNicknameAvailable(nick)) === false) {
          setNicknameFree(false);
          setError(NICKNAME_TAKEN_MESSAGE);
          return;
        }
        setError(toMessage(err, '가입하지 못했어요. 잠시 후 다시 시도해 주세요.'));
        return;
      }
      // 이미 인증까지 끝난 메일이면 Supabase 가 메일을 보내지 않고 빈 identities 를 돌려줌
      if (data.user && data.user.identities?.length === 0) {
        setError('이미 가입된 메일이에요. 로그인하거나 비밀번호 찾기를 해 주세요.');
        return;
      }
      if (data.session) {
        // 대시보드에서 메일 인증을 꺼 둔 경우: 바로 로그인됨
        router.replace(next);
        return;
      }
      setEmail(target);
      setCode('');
      setCooldown(RESEND_SECONDS);
      setMode('verify');
    });
  };

  // ── 회원가입: 인증 코드 확인 ──
  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) {
      setError('메일로 받은 숫자 코드를 입력해 주세요.');
      return;
    }
    await run(async () => {
      const { data, error: err } = await supabase!.auth.verifyOtp({ email, token, type: 'signup' });
      if (err || !data.session) {
        setError(toMessage(err, '인증하지 못했어요. 다시 시도해 주세요.'));
        return;
      }
      router.replace(next);
    });
  };

  // ── 비밀번호 찾기: 코드 발송 ──
  const sendResetCode = async (target: string) =>
    run(async () => {
      const { error: err } = await supabase!.auth.resetPasswordForEmail(target);
      if (err) {
        setError(toMessage(err, '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.'));
        return false;
      }
      setCooldown(RESEND_SECONDS);
      return true;
    });

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = schoolEmailOrError();
    if (!target) return;
    if (await sendResetCode(target)) {
      setEmail(target);
      setCode('');
      setPassword('');
      setPassword2('');
      setMode('reset-code');
    }
  };

  // ── 비밀번호 찾기: 코드 확인 + 새 비밀번호 ──
  const handleResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) {
      setError('메일로 받은 숫자 코드를 입력해 주세요.');
      return;
    }
    if (!passwordsOrError()) return;
    await run(async () => {
      const { data, error: err } = await supabase!.auth.verifyOtp({ email, token, type: 'recovery' });
      if (err || !data.session) {
        setError(toMessage(err, '인증하지 못했어요. 다시 시도해 주세요.'));
        return;
      }
      const { error: upErr } = await supabase!.auth.updateUser({ password });
      if (upErr) {
        // 코드 인증은 됐으므로 로그인 상태. 비밀번호만 다시 정하면 됨
        setError(toMessage(upErr, '비밀번호를 바꾸지 못했어요. 다시 시도해 주세요.'));
        return;
      }
      router.replace(next);
    });
  };

  const resend = async () => {
    if (mode === 'verify') {
      await run(async () => {
        const { error: err } = await supabase!.auth.resend({ type: 'signup', email });
        if (err) setError(toMessage(err, '인증 메일을 보내지 못했어요.'));
        else {
          setCooldown(RESEND_SECONDS);
          setInfo('인증 코드를 다시 보냈어요.');
        }
      });
    } else if (await sendResetCode(email)) {
      setInfo('인증 코드를 다시 보냈어요.');
    }
  };

  const inputBox =
    'flex items-center bg-white border border-slate-200 rounded-xl px-3 py-3 focus-within:ring-2 focus-within:ring-dongseo-700 focus-within:border-transparent';
  const inputText = 'flex-1 min-w-0 text-sm bg-transparent focus:outline-none text-slate-800 placeholder-slate-400';
  const primaryBtn =
    'w-full py-3 bg-dongseo-700 hover:bg-dongseo-800 disabled:opacity-60 text-white font-bold rounded-xl transition text-sm';
  const linkBtn = 'text-slate-500 hover:text-slate-800 py-1';

  const emailField = (
    <label className="block">
      <span className="sr-only">학교 메일 아이디</span>
      <div className={inputBox}>
        <Mail className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
        <input
          type="text"
          name="username"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="학교 메일 아이디"
          value={emailId}
          onChange={(e) => setEmailId(e.target.value)}
          className={inputText}
        />
        <span className="text-sm text-slate-500 shrink-0">@{ALLOWED_EMAIL_DOMAIN}</span>
      </div>
    </label>
  );

  const passwordField = (value: string, onChange: (v: string) => void, placeholder: string, autoComplete: string, withToggle = false) => (
    <label className="block">
      <span className="sr-only">{placeholder}</span>
      <div className={inputBox}>
        <Lock className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
        <input
          type={showPw ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={inputText}
        />
        {withToggle && (
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            className="p-1 -m-1 text-slate-400 hover:text-slate-700 shrink-0"
            aria-label={showPw ? '비밀번호 숨기기' : '비밀번호 보기'}
          >
            {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}
      </div>
    </label>
  );

  const newPasswordFields = (
    <>
      {passwordField(password, setPassword, mode === 'reset-code' ? '새 비밀번호' : '비밀번호', 'new-password', true)}
      {passwordField(password2, setPassword2, '비밀번호 확인', 'new-password')}
      <p className="text-[11px] text-slate-400 px-1">{PASSWORD_RULE}</p>
    </>
  );

  const codeField = (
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
  );

  const codeFooter = (back: Mode, backLabel: string) => (
    <div className="flex items-center justify-between text-xs">
      <button type="button" onClick={() => go(back)} className={linkBtn}>
        {backLabel}
      </button>
      <button type="button" disabled={busy || cooldown > 0} onClick={resend} className="text-dongseo-700 font-semibold disabled:text-slate-400 py-1">
        {cooldown > 0 ? `다시 보내기 (${cooldown}초)` : '코드 다시 보내기'}
      </button>
    </div>
  );

  const sentTo = (
    <>
      <span className="font-semibold text-slate-700">{email}</span>로 보낸 메일의 숫자 코드를 입력해 주세요. 메일이 안 보이면 스팸함도 확인해
      주세요.
    </>
  );

  return (
    <div className="p-4 space-y-5">
      <section className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-slate-900">{TITLES[mode]}</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            {mode === 'login' && `@${ALLOWED_EMAIL_DOMAIN} 메일과 비밀번호로 로그인해요.`}
            {mode === 'signup' && `@${ALLOWED_EMAIL_DOMAIN} 메일로 가입해요. 처음 한 번만 메일로 받은 코드로 본인 확인을 해요.`}
            {(mode === 'verify' || mode === 'reset-code') && sentTo}
            {mode === 'reset' && '가입한 학교 메일로 인증 코드를 보내 드려요. 코드를 확인하면 새 비밀번호를 정할 수 있어요.'}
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

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3">
            {emailField}
            {passwordField(password, setPassword, '비밀번호', 'current-password', true)}
            <button type="submit" disabled={busy || !emailId.trim() || !password} className={primaryBtn}>
              {busy ? '로그인 중...' : '로그인'}
            </button>
            <div className="flex items-center justify-between text-xs">
              <button type="button" onClick={() => go('reset')} className={linkBtn}>
                비밀번호를 잊었어요
              </button>
              <button type="button" onClick={() => go('signup')} className="text-dongseo-700 font-semibold py-1">
                회원가입
              </button>
            </div>
          </form>
        )}

        {mode === 'signup' && (
          <form onSubmit={handleSignup} className="space-y-3">
            {emailField}
            <label className="block">
              <span className="sr-only">닉네임</span>
              <div className={inputBox}>
                <UserRound className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  autoComplete="nickname"
                  maxLength={20}
                  placeholder="닉네임 (리뷰에 표시)"
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    setNicknameFree(null);
                  }}
                  onBlur={async () => {
                    const v = nickname.trim();
                    if (v && !checkNickname(v)) setNicknameFree(await isNicknameAvailable(v));
                  }}
                  className={inputText}
                />
              </div>
              <span
                className={`block text-[11px] px-1 mt-1 ${
                  nicknameFree === false ? 'text-red-600' : nicknameFree === true ? 'text-emerald-600' : 'text-slate-400'
                }`}
                aria-live="polite"
              >
                {nicknameFree === false
                  ? '이미 다른 사람이 쓰는 닉네임이에요.'
                  : nicknameFree === true
                    ? '사용할 수 있는 닉네임이에요.'
                    : `${NICKNAME_RULE} · 가입 후에도 바꿀 수 있어요`}
              </span>
            </label>
            {newPasswordFields}
            <button type="submit" disabled={busy || !emailId.trim() || !nickname.trim() || !password || !password2} className={primaryBtn}>
              {busy ? '보내는 중...' : '인증 코드 받기'}
            </button>
            <p className="text-xs text-center text-slate-500">
              이미 계정이 있나요?{' '}
              <button type="button" onClick={() => go('login')} className="text-dongseo-700 font-semibold py-1">
                로그인
              </button>
            </p>
          </form>
        )}

        {mode === 'verify' && (
          <form onSubmit={handleVerify} className="space-y-3">
            {codeField}
            <button type="submit" disabled={busy || code.length < 6} className={primaryBtn}>
              {busy ? '확인 중...' : '가입 완료'}
            </button>
            {codeFooter('signup', '정보 다시 입력')}
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="space-y-3">
            {emailField}
            <button type="submit" disabled={busy || !emailId.trim()} className={primaryBtn}>
              {busy ? '보내는 중...' : '인증 코드 받기'}
            </button>
            <button type="button" onClick={() => go('login')} className={`w-full text-xs ${linkBtn}`}>
              로그인으로 돌아가기
            </button>
          </form>
        )}

        {mode === 'reset-code' && (
          <form onSubmit={handleResetCode} className="space-y-3">
            {codeField}
            {newPasswordFields}
            <button type="submit" disabled={busy || code.length < 6 || !password || !password2} className={primaryBtn}>
              {busy ? '바꾸는 중...' : '비밀번호 바꾸기'}
            </button>
            {codeFooter('reset', '메일 주소 바꾸기')}
          </form>
        )}
      </section>

      <p className="text-[11px] text-slate-400 leading-relaxed px-1">
        로그인하면 학식 리뷰를 쓸 수 있고, 보관함·개인 일정·알림 설정이 계정에 저장돼 다른 기기에서도 이어져요. 로그인 전에 이 기기에 저장한 것도 함께 옮겨져요.
        학교 메일 주소는 본인 확인에만 쓰이고 다른 이용자에게 보이지 않아요. 비밀번호는 암호화되어 저장되며 운영팀도 볼 수 없어요.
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
