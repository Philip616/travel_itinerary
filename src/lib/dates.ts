/**
 * 行程最大支援天數上限（避免誤輸入跨年度大範圍造成過多天數列）
 */
export const MAX_TRIP_DAYS = 60;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDateUtc(dateStr: string): number | null {
  const match = ISO_DATE_RE.exec(dateStr);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

/**
 * 以純 UTC 日曆日加減天數，避免本機時區與 `toISOString()` 混用造成差一天。
 */
export function addDaysToDate(dateStr: string, offsetDays: number): string {
  const utcMs = parseIsoDateUtc(dateStr);
  if (utcMs === null || !Number.isFinite(offsetDays)) return '';
  const result = new Date(utcMs + Math.trunc(offsetDays) * 86_400_000);
  return result.toISOString().slice(0, 10);
}

/**
 * 計算兩個 `YYYY-MM-DD` 日期之間包含起訖日的總天數（同一天為 1）。
 * 格式無效回傳 0；`endDate < startDate` 回傳小於 1 的整數。
 */
export function diffDaysInclusive(startDate: string, endDate: string): number {
  const startMs = parseIsoDateUtc(startDate);
  const endMs = parseIsoDateUtc(endDate);
  if (startMs === null || endMs === null) return 0;
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

/**
 * 成對日期欄位（出發／回程、入住／退房、起飛／抵達）的連動。
 *
 * 第一個日期改變時，若第二個是空的或早於第一個，就帶入第一個的值。
 * 原生日期欄位會打開在目前值的月份，這樣第二個欄位的日曆就會直接開在同一個月。
 * 已填且不早於第一個的值不覆寫。
 *
 * 支援 `YYYY-MM-DD`（date）與 `YYYY-MM-DDTHH:mm`（datetime-local），兩者都可直接字串比較。
 */
export function syncEndDate(start: string, end: string): string {
  if (!start) return end;
  if (!end || end < start) return start;
  return end;
}
