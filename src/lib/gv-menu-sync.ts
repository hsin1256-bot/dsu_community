/**
 * 글로벌빌리지(학생생활관) 주간식단표 자동 동기화 — 이 파일이 유일한 구현입니다.
 *
 *   1) 학생생활관 식단 게시판에서 최신 주간식단표 이미지 URL 찾기
 *   2) 이미지가 지난번과 같으면 종료 (Gemini 호출 없음)
 *   3) Gemini Vision 으로 이미지 → JSON
 *   4) cafeteria_menus 에 날짜별 메뉴 저장, 지난주 메뉴는 is_active=false 로 숨김
 *      (삭제하지 않음 → 지난 리뷰와 월간 평점은 그대로 유지)
 *
 * 실행: GitHub Actions(.github/workflows/sync-gv-menu.yml) → scripts/sync-gv-menu.ts
 *      또는 POST /api/cafeteria/gv-sync (CRON_SECRET 필요)
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase, getSupabaseAdmin } from '@/lib/supabase-client';
import { currentYearKST, currentMonthKST } from '@/lib/date-kst';

export const GV_BOARD_URL = 'https://uni.dongseo.ac.kr/dormitory/index.php?pCode=MN5000024';
export const GV_PRICE_LABEL = '의무식 5,000원 / 일반 6,000원';
const GV_RESTAURANT = '글빌 식당';
const BASE_ORIGIN = 'https://uni.dongseo.ac.kr';
const USER_AGENT = 'Mozilla/5.0 (compatible; DSU-Campus-App/1.0)';

const PAGE_TIMEOUT_MS = 15_000;
const GEMINI_TIMEOUT_MS = 60_000;
const MAX_GEMINI_CALLS = 6;
const MAX_ITEMS_PER_MEAL = 15;
const MAX_ITEM_LENGTH = 60;

export interface ParsedGvDay {
  date: string; // 예) "11월 23일(월)"
  lunch: string[];
  dinner: string[];
  takeout: string[];
}

export interface ParsedGvWeeklyMenu {
  period: string; // 예) "11월 23일(월) ~ 11월 27일(금)"
  days: ParsedGvDay[];
}

export interface GvSyncState {
  restaurant: string;
  sourceUrl: string;
  lastImageUrl: string | null;
  period: string | null;
  lastSyncedAt: string | null;
}

export async function getGvSyncState(client: SupabaseClient | null = supabase): Promise<GvSyncState | null> {
  if (!client) return null;
  const { data, error } = await client
    .from('cafeteria_sync_state')
    .select('*')
    .eq('restaurant', GV_RESTAURANT)
    .maybeSingle();

  if (error || !data) return null;
  return {
    restaurant: data.restaurant,
    sourceUrl: data.source_url,
    lastImageUrl: data.last_image_url,
    period: data.period,
    lastSyncedAt: data.last_synced_at,
  };
}

/** 1단계: 식단 게시판에서 최신 주간식단표 이미지 URL 크롤링 */
export async function crawlLatestGvMenuImage(): Promise<{
  boardUrl: string;
  imageUrls: string[];
  weeklyMenuImageUrl: string | null;
}> {
  const res = await fetch(GV_BOARD_URL, {
    headers: { 'User-Agent': USER_AGENT },
    cache: 'no-store',
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`학생생활관 식단표 페이지 요청 실패: HTTP ${res.status}`);

  const html = await res.text();
  const imgRegex = /<img[^>]+src=["'](\/_Data\/SiteFiles\/dormitory\/[^"']+)["'][^>]*>/gi;
  const imageUrls: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(html)) !== null) {
    const absUrl = `${BASE_ORIGIN}${m[1]}`;
    if (!imageUrls.includes(absUrl)) imageUrls.push(absUrl);
  }

  // 첫 번째 이미지는 상단 안내 배너, 마지막 이미지가 실제 주간식단표
  const weeklyMenuImageUrl = imageUrls.length >= 2 ? imageUrls[imageUrls.length - 1] : imageUrls[0] || null;
  return { boardUrl: GV_BOARD_URL, imageUrls, weeklyMenuImageUrl };
}

const PROMPT = `당신은 동서대학교 글로벌빌리지(학생생활관) 주간식단표 이미지를 정확하게 JSON으로 변환하는 파서입니다.
이미지 속 요일별 식단표를 읽고 아래 JSON 형식으로만 응답하세요. 식단이 없는 요일(공휴일 등)은 빼세요.
메뉴 이름은 이미지에 적힌 한글 표기 그대로 정확하게 추출하세요.

{
  "period": "11월 16일(월) ~ 11월 20일(금)",
  "days": [
    {
      "date": "11월 16일(월)",
      "lunch": ["주메뉴", "국", "반찬1", "반찬2", "밥", "김치"],
      "dinner": ["주메뉴", "국", "반찬1", "반찬2", "밥", "김치"],
      "takeout": ["샌드위치*구운란", "음료 택 1"]
    }
  ]
}`;

async function listGeminiFlashModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.models || [])
      .filter(
        (m: any) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          typeof m.name === 'string' &&
          /gemini.*flash/i.test(m.name) &&
          !/tts|image|audio|thinking|live|embedding/i.test(m.name)
      )
      .map((m: any) => String(m.name).replace(/^models\//, ''));
  } catch {
    return [];
  }
}

function toStringList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_ITEMS_PER_MEAL);
}

/** Gemini 응답을 검증해 안전한 형태로만 돌려줌 (형식이 틀리면 예외) */
export function normalizeParsedMenu(raw: unknown): ParsedGvWeeklyMenu {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const days = (Array.isArray(obj.days) ? obj.days : [])
    .slice(0, 7)
    .map((d: any) => ({
      date: typeof d?.date === 'string' ? d.date.trim().slice(0, 30) : '',
      lunch: toStringList(d?.lunch),
      dinner: toStringList(d?.dinner),
      takeout: toStringList(d?.takeout),
    }))
    .filter((d) => d.date && (d.lunch.length || d.dinner.length || d.takeout.length));
  if (days.length === 0) throw new Error('파싱된 요일별 식단 데이터가 비어 있습니다.');
  const period = typeof obj.period === 'string' && obj.period.trim() ? obj.period.trim().slice(0, 60) : `${days[0].date} ~ ${days[days.length - 1].date}`;
  return { period, days };
}

/** 2단계: 식단표 이미지를 Gemini Vision 으로 파싱 */
export async function parseGvMenuImageWithGemini(imageUrl: string): Promise<ParsedGvWeeklyMenu> {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!apiKey) throw new Error('GEMINI_API_KEY 환경변수가 설정되지 않았습니다.');

  const imgRes = await fetch(imageUrl, {
    headers: { 'User-Agent': USER_AGENT, Referer: GV_BOARD_URL },
    cache: 'no-store',
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  });
  if (!imgRes.ok) throw new Error(`식단표 이미지 다운로드 실패: HTTP ${imgRes.status}`);
  const mimeType = imgRes.headers.get('content-type')?.split(';')[0] || 'image/png';
  if (!mimeType.startsWith('image/')) throw new Error(`식단표가 이미지가 아닙니다: ${mimeType}`);
  const base64Image = Buffer.from(await imgRes.arrayBuffer()).toString('base64');

  const body = JSON.stringify({
    contents: [{ parts: [{ text: PROMPT }, { inlineData: { mimeType, data: base64Image } }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json' },
  });

  const models = ['gemini-flash-latest'];
  for (const m of await listGeminiFlashModels(apiKey)) if (!models.includes(m)) models.push(m);

  // 모델별 최대 2번, 전체 최대 MAX_GEMINI_CALLS 번. 시간 초과·네트워크 오류도 다음 시도로 넘어감.
  const errors: string[] = [];
  let calls = 0;
  for (const model of models) {
    for (let attempt = 1; attempt <= 2 && calls < MAX_GEMINI_CALLS; attempt++) {
      calls++;
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
          }
        );
        if (res.ok) {
          const json = await res.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (typeof text !== 'string') throw new Error('응답에 JSON 텍스트가 없음');
          console.log(`[GV-Sync] ${model} 로 파싱 성공`);
          return normalizeParsedMenu(JSON.parse(text));
        }
        errors.push(`${model} HTTP ${res.status}`);
        if (res.status !== 503 && res.status !== 429) break; // 재시도해도 소용없는 오류 → 다음 모델
      } catch (e) {
        errors.push(`${model} ${e instanceof Error ? e.name + ': ' + e.message : String(e)}`.slice(0, 200));
      }
      console.warn(`[GV-Sync] ${errors[errors.length - 1]}`);
      await new Promise((r) => setTimeout(r, attempt * 2500));
    }
    if (calls >= MAX_GEMINI_CALLS) break;
  }
  throw new Error(`Gemini Vision 파싱 실패 (${calls}번 시도): ${errors.join(' / ')}`);
}

/**
 * "11월 23일(월)" → "2026-11-23" (연도는 한국 시간 기준 올해, 연말·연초 넘어가는 주 보정)
 * 형식이 다르면 null
 */
export function gvDayToIsoDate(label: string, now = new Date()): string | null {
  const m = label.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (!m) return null;
  const month = +m[1];
  const day = +m[2];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let year = currentYearKST(now);
  const nowMonth = currentMonthKST(now);
  if (nowMonth === 12 && month === 1) year += 1;
  if (nowMonth === 1 && month === 12) year -= 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function buildGvMenuRows(parsed: ParsedGvWeeklyMenu, now = new Date()) {
  const rows: Array<{
    id: string;
    restaurant: string;
    category: string;
    name: string;
    corner_name: string;
    price: string;
    menu_items: string[];
    sort_order: number;
    is_active: boolean;
  }> = [];
  let sortOrder = 1;
  for (const day of parsed.days) {
    const iso = gvDayToIsoDate(day.date, now);
    if (!iso) throw new Error(`날짜 형식을 알 수 없습니다: "${day.date}"`);
    const slots = [
      { key: 'lunch', label: '중식', items: day.lunch },
      { key: 'dinner', label: '석식', items: day.dinner },
      { key: 'takeout', label: 'Take-Out', items: day.takeout },
    ];
    for (const slot of slots) {
      if (slot.items.length === 0) continue;
      rows.push({
        // 날짜가 들어간 id → 매주 새 메뉴로 저장되어 지난주 리뷰가 이번 주 메뉴에 붙지 않음
        id: `gv-${iso}-${slot.key}`,
        restaurant: GV_RESTAURANT,
        category: day.date,
        name: `[${slot.label}] ${slot.items[0]}`,
        corner_name: slot.label,
        price: GV_PRICE_LABEL,
        menu_items: slot.items,
        sort_order: sortOrder++,
        is_active: true,
      });
    }
  }
  if (rows.length === 0) throw new Error('변환된 글빌 식당 메뉴가 0건입니다.');
  return rows;
}

/** 3단계: 크롤링 → 파싱 → DB 반영 */
export async function syncGvWeeklyMenuToSupabase(options?: { force?: boolean }) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error('SUPABASE_SERVICE_ROLE_KEY 가 없어 DB 에 쓸 수 없습니다.');

  const force = Boolean(options?.force);
  const currentState = await getGvSyncState(admin);
  const crawl = await crawlLatestGvMenuImage();

  if (!crawl.weeklyMenuImageUrl) {
    return { updated: false, reason: 'no_image_found', message: '식단표 페이지에서 주간식단표 이미지를 찾지 못했습니다.' };
  }
  if (!force && currentState?.lastImageUrl === crawl.weeklyMenuImageUrl) {
    return {
      updated: false,
      reason: 'already_up_to_date',
      imageUrl: crawl.weeklyMenuImageUrl,
      period: currentState.period,
      message: '이미 최신 주간식단표가 반영되어 있습니다.',
    };
  }

  const parsed = await parseGvMenuImageWithGemini(crawl.weeklyMenuImageUrl);
  const rows = buildGvMenuRows(parsed);

  const { error: upsertErr } = await admin.from('cafeteria_menus').upsert(rows, { onConflict: 'id' });
  if (upsertErr) throw new Error(`cafeteria_menus 저장 실패: ${upsertErr.message}`);

  // 이번 주에 없는 글빌 메뉴(지난주, 공휴일로 빠진 요일 등)는 숨김. 삭제하지 않으므로 리뷰는 유지됨.
  const newIds = rows.map((r) => r.id);
  const { error: hideErr } = await admin
    .from('cafeteria_menus')
    .update({ is_active: false })
    .eq('restaurant', GV_RESTAURANT)
    .eq('is_active', true)
    .not('id', 'in', `(${newIds.map((id) => `"${id}"`).join(',')})`);
  if (hideErr) throw new Error(`지난 메뉴 숨김 처리 실패: ${hideErr.message}`);

  const { error: stateErr } = await admin.from('cafeteria_sync_state').upsert(
    {
      restaurant: GV_RESTAURANT,
      source_url: GV_BOARD_URL,
      last_image_url: crawl.weeklyMenuImageUrl,
      period: parsed.period,
      last_synced_at: new Date().toISOString(),
    },
    { onConflict: 'restaurant' }
  );
  if (stateErr) throw new Error(`cafeteria_sync_state 저장 실패: ${stateErr.message}`);

  return {
    updated: true,
    reason: 'synced',
    imageUrl: crawl.weeklyMenuImageUrl,
    period: parsed.period,
    menuCount: rows.length,
    message: `글빌 식당 주간식단표(${parsed.period}, ${rows.length}건)를 반영했습니다.`,
  };
}
