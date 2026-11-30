import { timingSafeEqual } from 'crypto';

/**
 * 예약 작업용 API 인증: `Authorization: Bearer <CRON_SECRET>`
 * CRON_SECRET 이 설정되지 않았으면 항상 거부합니다 (비밀값 없이 열리는 일이 없도록).
 */
export function isCronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get('authorization') || '';
  if (!secret || !header.toLowerCase().startsWith('bearer ')) return false;
  const a = Buffer.from(header.slice(7).trim());
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
