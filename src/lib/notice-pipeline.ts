/**
 * 공지 동기화 파이프라인 (예약 실행 전용: /api/sync 에서만 호출)
 *
 *   학교 게시판 목록 크롤링
 *     → DB 에 없거나 ai_status 가 pending/failed 인 공지만 골라
 *     → 상세 본문 크롤링 → Gemini 요약 → notices 저장
 *
 * 이미 요약된 공지는 다시 요약하지 않으므로, 새 공지가 없으면 Gemini 호출이 0번입니다.
 * 한 번 실행할 때 요약하는 공지 수에는 상한(AI_BUDGET_PER_RUN)이 있습니다.
 *   - 새 공지는 상한을 넘어도 항상 저장합니다 (요약 없이 pending 으로).
 *   - 이미 저장된 pending/failed 공지는 상한을 넘으면 다음 실행으로 미룹니다.
 *   - 남은 한도는 summarizeNoticeBacklog 로 목록 밖(오래된) 요약 대기 공지에 씁니다.
 */

import { Notice, SyncableNoticeCategory } from '@/types';
import { scrapeNoticeList, scrapeNoticeDetail, SYNCABLE_CATEGORIES } from '@/lib/dsu/notice-crawler';
import { analyzeNoticeWithAI, analyzeNoticeWithoutAI } from '@/lib/llm-extractor';
import { noticeRetentionCutoff } from '@/lib/retention';
import { getNoticeSyncState, upsertNotices, updateNoticeViews, getNoticesNeedingSummary, updateNoticeSummary } from '@/lib/db/notices';

export interface CategorySyncResult {
  category: SyncableNoticeCategory;
  scraped: number;
  processed: number;
  skipped: number;
  failed: number;
  /** 요약 한도를 다 써서 다음 실행으로 미룬 공지 수 */
  deferred: number;
  /** 이번에 처음 저장된 공지 (키워드 푸시 알림용) */
  newNotices: Notice[];
  error?: string;
}

const CHUNK_SIZE = 3;
/** 한 번 실행할 때 Gemini 로 요약하는 최대 공지 수 (GitHub Actions 20분 제한 안에 끝나도록) */
export const AI_BUDGET_PER_RUN = 15;

export interface AiBudget {
  remaining: number;
}

export const createAiBudget = (n = AI_BUDGET_PER_RUN): AiBudget => ({ remaining: n });

async function syncCategory(
  category: SyncableNoticeCategory,
  limit: number,
  budget: AiBudget
): Promise<CategorySyncResult> {
  const result: CategorySyncResult = { category, scraped: 0, processed: 0, skipped: 0, failed: 0, deferred: 0, newNotices: [] };

  // 보관 기간(6개월)이 지난 공지는 다시 저장하지 않음
  const cutoff = noticeRetentionCutoff();
  const list = (
    await scrapeNoticeList(category, {
      maxPages: Math.max(1, Math.ceil(limit / 15)),
      targetCount: limit,
    })
  ).filter((n) => !n.date || n.date >= cutoff);
  result.scraped = list.length;

  const state = await getNoticeSyncState(list.map((n) => n.id));
  // Gemini 키가 없으면 요약 재시도가 의미 없으므로 새 공지만 처리 (학교 사이트 재요청 방지)
  const canSummarize = Boolean(process.env.GEMINI_API_KEY);
  const candidates = list.filter((n) => {
    const s = state.get(n.id);
    if (!s) return true;
    return canSummarize && (s.aiStatus === 'pending' || s.aiStatus === 'failed');
  });

  // 요약 한도 배정: 목록 순서(최신 글 먼저)대로. 한도를 넘은 기존 공지는 이번엔 건너뜀
  const targets: { item: (typeof list)[number]; useAI: boolean }[] = [];
  for (const item of candidates) {
    const useAI = canSummarize && budget.remaining > 0;
    if (useAI) budget.remaining--;
    if (useAI || !state.has(item.id)) targets.push({ item, useAI });
    else result.deferred++;
  }
  result.skipped = list.length - candidates.length;

  // 이미 요약된 공지는 조회수만 갱신
  const targetIds = new Set(targets.map((t) => t.item.id));
  await updateNoticeViews(
    list.filter((n) => !targetIds.has(n.id) && state.has(n.id)).map((n) => ({ id: n.id, views: n.views }))
  );

  const toSave: Notice[] = [];
  for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
    const chunk = targets.slice(i, i + CHUNK_SIZE);
    await Promise.all(
      chunk.map(async ({ item, useAI }) => {
        try {
          const detail = await scrapeNoticeDetail(item.url);
          const ai = useAI
            ? await analyzeNoticeWithAI(item.title, detail.contentText, detail.hasImages, item.date)
            : analyzeNoticeWithoutAI(item.title, detail.contentText, detail.hasImages);
          toSave.push({
            ...item,
            // 같은 글이 여러 게시판에 올라온 경우 처음 저장된 카테고리를 유지
            category: (state.get(item.id)?.category as Notice['category']) || category,
            title: ai.cleanTitle,
            rawTitle: item.title,
            contentHtml: detail.contentHtml,
            contentText: detail.contentText,
            attachments: detail.attachments,
            aiStatus: ai.status,
            aiSummary: ai.summary,
            aiDeadline: ai.deadlineDate || undefined,
            aiKeywords: ai.keywords,
          });
          if (ai.status === 'failed') result.failed++;
          else result.processed++; // pending(키 없음)도 본문 저장은 성공
        } catch (err) {
          result.failed++;
          console.error(`[notice-sync] ${category} #${item.id} 처리 실패:`, err);
        }
      })
    );
  }

  await upsertNotices(toSave);
  // 같은 공지가 여러 게시판에 있으면 처음 게시판에서만 새 공지로 셈 (중복 알림 방지)
  result.newNotices = toSave.filter((n) => !state.has(n.id));
  return result;
}

/**
 * @param categories 동기화할 카테고리 (기본: 전체 5개)
 * @param limitPerCategory 카테고리별로 확인할 최신 글 수
 */
export async function runNoticeSync(
  categories: SyncableNoticeCategory[] = SYNCABLE_CATEGORIES,
  limitPerCategory = 15,
  budget: AiBudget = createAiBudget()
): Promise<CategorySyncResult[]> {
  const results: CategorySyncResult[] = [];
  // 학교 서버 부담을 줄이기 위해 카테고리는 순서대로 처리
  for (const category of categories) {
    try {
      results.push(await syncCategory(category, limitPerCategory, budget));
    } catch (err) {
      results.push({
        category,
        scraped: 0,
        processed: 0,
        skipped: 0,
        failed: 0,
        deferred: 0,
        newNotices: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return results;
}

export interface BacklogResult {
  picked: number;
  processed: number;
  failed: number;
  error?: string;
}

/**
 * 게시판 최신 목록 밖으로 밀려나 다시 요약될 기회가 없던 pending/failed 공지를 요약합니다.
 * 학교 사이트를 다시 요청하지 않고 DB 에 저장된 본문으로 요약합니다.
 * @param startedAt 이번 실행 시작 시각. 이번 실행에서 이미 시도한 공지는 건너뜀
 */
export async function summarizeNoticeBacklog(budget: AiBudget, startedAt: Date = new Date()): Promise<BacklogResult> {
  const result: BacklogResult = { picked: 0, processed: 0, failed: 0 };
  if (!process.env.GEMINI_API_KEY || budget.remaining <= 0) return result;
  try {
    const items = await getNoticesNeedingSummary(budget.remaining, startedAt.toISOString());
    budget.remaining -= items.length;
    result.picked = items.length;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      await Promise.all(
        items.slice(i, i + CHUNK_SIZE).map(async (n) => {
          try {
            const ai = await analyzeNoticeWithAI(n.rawTitle, n.contentText, n.hasImages, n.date);
            await updateNoticeSummary(n.id, {
              title: ai.cleanTitle,
              status: ai.status,
              summary: ai.summary,
              deadline: ai.deadlineDate,
              keywords: ai.keywords,
            });
            if (ai.status === 'failed') result.failed++;
            else result.processed++;
          } catch (err) {
            result.failed++;
            console.error(`[notice-backlog] #${n.id} 처리 실패:`, err);
          }
        })
      );
    }
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
  }
  return result;
}
