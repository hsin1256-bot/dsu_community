import { getSupabaseAdmin } from '@/lib/supabase-client';
import type { AccountData } from '@/lib/account-data';

/** 서버 전용: 계정에 저장된 보관함·일정·알림 설정·키워드. 아직 없으면 null */
export async function getUserAppData(userId: string): Promise<AccountData | null> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('서버 저장소가 설정되지 않았어요.');
  const { data, error } = await admin.from('user_app_data').select('data').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('계정 데이터를 불러오지 못했어요.');
  return (data?.data as AccountData) ?? null;
}

/** 서버 전용: 바뀐 항목만 덮어씀 */
export async function patchUserAppData(userId: string, patch: AccountData): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('서버 저장소가 설정되지 않았어요.');
  const { error } = await admin.rpc('patch_user_app_data', { p_user_id: userId, p_patch: patch });
  if (error) throw new Error('계정에 저장하지 못했어요.');
}
