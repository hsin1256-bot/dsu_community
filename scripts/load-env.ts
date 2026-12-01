/**
 * .env.local 이 있으면 읽어서 process.env 에 넣습니다. (이미 설정된 값은 덮어쓰지 않음)
 * GitHub Actions 에서는 파일이 없으므로 Secrets 로 넘어온 환경 변수만 사용합니다.
 * ⚠️ supabase-client 가 import 시점에 환경 변수를 읽으므로, 동기화 코드는 이 함수 다음에 동적 import 합니다.
 */
import { existsSync, readFileSync } from 'node:fs';

export function loadEnvLocal(path = '.env.local'): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const [, key, raw] = m;
    if (process.env[key] === undefined) process.env[key] = raw.replace(/^['"]|['"]$/g, '');
  }
}
