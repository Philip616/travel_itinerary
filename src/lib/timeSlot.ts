/**
 * 地點「預計時段」(spot_items.time_slot) 的解析與格式化。
 *
 * 儲存格式維持自由文字欄位，但由時間選擇器寫入時固定為：
 *   - 起訖：`HH:mm - HH:mm`
 *   - 只有開始：`HH:mm`
 *
 * 舊資料可能是手打的任意文字；解析不了時回傳 null，呼叫端應保留原文不覆寫。
 */

export interface TimeRange {
  /** `HH:mm`，未選時為空字串 */
  start: string;
  /** `HH:mm`，未選時為空字串 */
  end: string;
}

const TIME_PATTERN = /^([01]?\d|2[0-3])[:：]([0-5]\d)$/;
const RANGE_SEPARATOR = /\s*(?:-|~|～|–|—|至|到)\s*/;

function normalizeTime(raw: string): string | null {
  const match = TIME_PATTERN.exec(raw.trim());
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

/** 解析 time_slot 字串；空值回傳空區間，無法解析的舊格式回傳 null。 */
export function parseTimeSlot(value: string | undefined): TimeRange | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return { start: '', end: '' };

  const parts = trimmed.split(RANGE_SEPARATOR);
  if (parts.length === 1) {
    const start = normalizeTime(parts[0]);
    return start ? { start, end: '' } : null;
  }
  if (parts.length === 2) {
    const start = normalizeTime(parts[0]);
    const end = normalizeTime(parts[1]);
    return start && end ? { start, end } : null;
  }
  return null;
}

/** 將時間區間轉為儲存用字串；沒有開始時間時回傳空字串。 */
export function formatTimeSlot({ start, end }: TimeRange): string {
  if (!start) return '';
  return end ? `${start} - ${end}` : start;
}

/** 驗證時間區間，合法時回傳 null，否則回傳錯誤訊息。 */
export function validateTimeRange({ start, end }: TimeRange): string | null {
  if (!start && end) return '請先選擇開始時間';
  if (start && end && end <= start) return '結束時間必須晚於開始時間';
  return null;
}
