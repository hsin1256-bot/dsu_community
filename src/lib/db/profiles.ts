import { getSupabaseAdmin } from '@/lib/supabase-client';

/** 서버 전용: 계정의 확정 닉네임 (profiles 표). 없으면 null → 호출부가 user_metadata 값으로 대신함 */
export async function getProfileNickname(userId: string): Promise<string | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin.from('profiles').select('nickname').eq('user_id', userId).maybeSingle();
  if (error || !data) return null;
  return typeof data.nickname === 'string' && data.nickname.trim() ? data.nickname.trim() : null;
}
