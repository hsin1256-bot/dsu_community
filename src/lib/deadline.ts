/**
 * AI 가 뽑은 마감일의 연도 바로잡기.
 * 공지 본문에는 "~ 11/23" 처럼 연도 없이 쓰는 경우가 많아, AI 가 엉뚱한 연도(작년·내년)를 붙이곤 합니다.
 * 마감일이 게시일보다 한참 이전이거나 너무 먼 미래면, 같은 월·일 중 게시일에 가장 가까운 앞으로의 날짜로 고칩니다.
 */
const DAY = 86_400_000;
/** 게시일보다 이만큼 이전까지는 그대로 둠 (지난 마감을 다시 알리는 공지 등) */
const PAST_TOLERANCE_DAYS = 14;
/** 게시일 이후 이만큼보다 먼 마감은 연도 착오로 봄 */
const FUTURE_LIMIT_DAYS = 300;

const toTime = (ymd: string) => Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function normalizeDeadline(deadline: string | null | undefined, postDate: string | null | undefined): string | null {
  if (!isYmd(deadline)) return null;
  if (!isYmd(postDate)) return deadline;
  const post = toTime(postDate);
  const diffDays = (toTime(deadline) - post) / DAY;
  if (diffDays >= -PAST_TOLERANCE_DAYS && diffDays <= FUTURE_LIMIT_DAYS) return deadline;

  const md = deadline.slice(5); // MM-DD
  const postYear = Number(postDate.slice(0, 4));
  for (const year of [postYear - 1, postYear, postYear + 1]) {
    const candidate = `${year}-${md}`;
    const t = toTime(candidate);
    // 2월 29일처럼 그해에 없는 날짜는 건너뜀
    if (new Date(t).toISOString().slice(0, 10) !== candidate) continue;
    const d = (t - post) / DAY;
    if (d >= -PAST_TOLERANCE_DAYS && d <= FUTURE_LIMIT_DAYS) return candidate;
  }
  return null; // 어떤 연도로도 말이 안 되면 마감일 없음으로
}
