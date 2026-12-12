import { getCurrentUser, CurrentUser } from '@/lib/current-user';

/**
 * 관리자 = 서버 환경변수 ADMIN_EMAILS (쉼표로 구분) 에 있는 학교 메일로 로그인한 사용자.
 * 목록은 서버에만 있고 브라우저로 보내지 않습니다.
 */
export function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && getAdminEmails().includes(String(email).trim().toLowerCase());
}

/** 관리자면 사용자 정보, 아니면 null. API 라우트에서 Authorization: Bearer <토큰> 으로 확인 */
export async function requireAdmin(req: Request): Promise<CurrentUser | null> {
  const user = await getCurrentUser(req);
  return user.isAuthenticated && isAdminEmail(user.email) ? user : null;
}
