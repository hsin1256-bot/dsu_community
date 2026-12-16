'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase-client';
import { CurrentUser, GUEST_USER, formatSupabaseUser } from '@/lib/current-user';
import { isAllowedEmail } from '@/lib/auth-domain';
import { flushAccountSync } from '@/lib/account-sync';
import { checkNickname, isNicknameAvailable, NICKNAME_TAKEN_MESSAGE } from '@/lib/nickname';

/**
 * 현재 로그인 상태를 구독하는 훅. 로그인·로그아웃·닉네임 변경 시 자동으로 갱신됩니다.
 * 학교 메일이 아닌 계정의 세션이 남아 있으면 로그아웃시킵니다.
 */
export function useCurrentUser(): { user: CurrentUser; loading: boolean } {
  const [user, setUser] = useState<CurrentUser>(GUEST_USER);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    const client = supabase;
    let active = true;

    const apply = (sessionUser: Parameters<typeof formatSupabaseUser>[0] | null | undefined) => {
      if (!active) return;
      if (sessionUser && !isAllowedEmail(sessionUser.email)) {
        void client.auth.signOut();
        setUser(GUEST_USER);
      } else {
        setUser(sessionUser ? formatSupabaseUser(sessionUser) : GUEST_USER);
      }
      setLoading(false);
    };

    client.auth.getSession().then(({ data }) => apply(data.session?.user));
    const { data: sub } = client.auth.onAuthStateChange((_event, session) => apply(session?.user));
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return { user, loading };
}

/** 로그아웃. 아직 계정에 못 보낸 변경을 먼저 저장한 뒤 나감 (이 기기의 보관함·일정은 AccountSync 가 지움) */
export async function signOut(): Promise<void> {
  await flushAccountSync();
  await supabase?.auth.signOut();
}

/** 닉네임 변경 (Supabase user_metadata). 중복이면 DB 가 거부합니다. 이미 쓴 리뷰의 닉네임은 바뀌지 않습니다. */
export async function updateNickname(nickname: string): Promise<void> {
  if (!supabase) throw new Error('로그인 서버에 연결할 수 없어요.');
  const value = nickname.trim();
  const problem = checkNickname(value);
  if (problem) throw new Error(problem);
  if ((await isNicknameAvailable(value)) === false) {
    // 내 현재 닉네임과 같으면(대소문자만 바꾸는 경우 등) DB 가 판단하도록 그대로 진행
    const { data } = await supabase.auth.getUser();
    const mine = String(data.user?.user_metadata?.nickname || '').trim().toLowerCase();
    if (mine !== value.toLowerCase()) throw new Error(NICKNAME_TAKEN_MESSAGE);
  }
  const { error } = await supabase.auth.updateUser({ data: { nickname: value } });
  if (error) {
    if ((await isNicknameAvailable(value)) === false) throw new Error(NICKNAME_TAKEN_MESSAGE);
    throw new Error('닉네임을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
}
