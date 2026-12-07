import { createHmac } from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase-client';

/**
 * 요청 횟수 제한 (key 당 windowMs 안에 limit 회). 서버 API 전용.
 *
 * Supabase 의 rate_limit_hit() 함수(마이그레이션 20261207000001)로 셉니다.
 * 서버가 여러 대(Vercel 서버리스)여도 같은 숫자를 봅니다.
 * DB 를 쓸 수 없으면(키 없음·마이그레이션 전·장애) 이 서버의 메모리로 대신 셉니다.
 */

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return (forwarded?.split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim();
}

/** "feedback:1.2.3.4" → "feedback:<HMAC>" : DB 에 IP·사용자 ID 를 그대로 남기지 않음 */
function maskKey(key: string): string {
  const i = key.indexOf(':');
  const scope = i > 0 ? key.slice(0, i) : 'default';
  const id = i > 0 ? key.slice(i + 1) : key;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dsu-rate-limit';
  return `${scope.slice(0, 40)}:${createHmac('sha256', secret).update(id).digest('base64url')}`;
}

let warned = false;

export async function checkRateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const { data, error } = await admin.rpc('rate_limit_hit', {
      p_key: maskKey(key),
      p_limit: limit,
      p_window_seconds: Math.max(1, Math.ceil(windowMs / 1000)),
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (!error && row && typeof row.allowed === 'boolean') {
      return { ok: row.allowed, retryAfterSec: Number(row.retry_after_seconds) || 0 };
    }
    if (!warned) {
      warned = true;
      console.warn('[rate-limit] DB 제한을 쓸 수 없어 메모리로 셉니다:', error?.message || '응답 형식 오류');
    }
  }
  return checkMemoryRateLimit(key, limit, windowMs);
}

// ── DB 를 못 쓸 때의 대체: 이 서버 메모리 (서버가 여러 대면 대략적인 제한) ──
const buckets = new Map<string, number[]>();

export function checkMemoryRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const recent = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return { ok: false, retryAfterSec: Math.ceil((windowMs - (now - recent[0])) / 1000) };
  }
  recent.push(now);
  buckets.set(key, recent);
  // 메모리가 계속 커지지 않도록 가끔 정리
  if (buckets.size > 5000) {
    buckets.forEach((times, k) => {
      if (times.every((t) => now - t >= windowMs)) buckets.delete(k);
    });
  }
  return { ok: true, retryAfterSec: 0 };
}
