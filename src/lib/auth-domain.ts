/**
 * 로그인 허용 메일 도메인. 학교 메일(@dongseo.ac.kr)만 로그인할 수 있습니다.
 * 클라이언트(입력 검사)와 서버(토큰 검증) 양쪽에서 같은 규칙을 씁니다.
 */
export const ALLOWED_EMAIL_DOMAIN = 'dongseo.ac.kr';

export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${ALLOWED_EMAIL_DOMAIN}`);
}

/** 아이디 부분만 입력받아 학교 메일 주소로 만듭니다. 잘못된 형식이면 null. */
export function toSchoolEmail(localPart: string): string | null {
  const id = localPart.trim().toLowerCase().replace(new RegExp(`@${ALLOWED_EMAIL_DOMAIN.replace('.', '\\.')}$`), '');
  if (!/^[a-z0-9._%+-]{1,64}$/.test(id)) return null;
  return `${id}@${ALLOWED_EMAIL_DOMAIN}`;
}
