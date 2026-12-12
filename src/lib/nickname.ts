import { supabase } from '@/lib/supabase-client';

/**
 * 닉네임 규칙 (가입·변경 공통). 중복은 DB(profiles 고유 제약, 마이그레이션 20261210000001)가 최종 확인합니다.
 */
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 20;
export const NICKNAME_RULE = `${NICKNAME_MIN}~${NICKNAME_MAX}자, 다른 사람과 겹치지 않게`;

// 운영진을 사칭할 수 있는 이름 (관리자 계정은 서버에서 직접 만듦)
const RESERVED = ['관리자', '운영자', '운영팀', '동서대학교', 'admin', 'administrator', 'operator'];

/** 문제가 없으면 null, 있으면 이용자에게 보여줄 문장 */
export function checkNickname(nickname: string): string | null {
  const v = nickname.trim();
  if (v.length < NICKNAME_MIN || v.length > NICKNAME_MAX) return `닉네임은 ${NICKNAME_MIN}~${NICKNAME_MAX}자로 입력해 주세요.`;
  if (/[<>"'`\\]/.test(v)) return '닉네임에 쓸 수 없는 문자가 있어요.';
  const compact = v.replace(/\s/g, '').toLowerCase();
  if (RESERVED.some((w) => compact.includes(w))) return '운영진으로 오해할 수 있는 닉네임은 쓸 수 없어요.';
  return null;
}

/** 사용할 수 있으면 true, 이미 쓰고 있으면 false, 확인할 수 없으면(마이그레이션 전·오류) null */
export async function isNicknameAvailable(nickname: string): Promise<boolean | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('nickname_available', { p_nickname: nickname.trim() });
  if (error || typeof data !== 'boolean') return null;
  return data;
}

export const NICKNAME_TAKEN_MESSAGE = '이미 다른 사람이 쓰는 닉네임이에요. 다른 닉네임을 정해 주세요.';
