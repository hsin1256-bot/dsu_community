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

export const PASSWORD_RULE = '8자 이상, 영문과 숫자를 함께 써 주세요.';

/** 비밀번호 규칙 검사. 문제가 없으면 null, 있으면 이용자에게 보여줄 문장. */
export function checkPassword(password: string): string | null {
  if (password.length < 8) return `비밀번호는 ${PASSWORD_RULE}`;
  // Supabase(bcrypt)는 72바이트까지만 비교하므로 그 이상은 막음
  if (new TextEncoder().encode(password).length > 72) return '비밀번호가 너무 길어요. 72바이트(영문 72자) 이하로 써 주세요.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return `비밀번호는 ${PASSWORD_RULE}`;
  return null;
}
