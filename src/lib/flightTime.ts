/**
 * 航班起飛／抵達時間的 24 小時制解析、轉換與格式化。
 *
 * 資料庫欄位 (flights.departure_time / arrival_time) 儲存 ISO 8601 字串，
 * 前端表單以本地時區的日期 (YYYY-MM-DD) 搭配 24 小時制「時 / 分」(00-23 / 00-59) 編輯。
 */

export interface FlightDateTimeParts {
  /** `YYYY-MM-DD`，未填時為空字串 */
  date: string;
  /** `00`–`23`，未選時為空字串 */
  hour: string;
  /** `00`–`59`，未選時為空字串 */
  minute: string;
}

export const EMPTY_FLIGHT_DATE_TIME: FlightDateTimeParts = {
  date: '',
  hour: '',
  minute: '',
};

export const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
export const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseValidDate(iso: string | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 將 ISO 時間字串解析為本地時區的日期與 24 小時制時分；無效或空值回傳空欄位。 */
export function parseFlightDateTime(iso: string | undefined): FlightDateTimeParts {
  const d = parseValidDate(iso);
  if (!d) return EMPTY_FLIGHT_DATE_TIME;
  const year = d.getFullYear();
  const month = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  return {
    date: `${year}-${month}-${day}`,
    hour: pad2(d.getHours()),
    minute: pad2(d.getMinutes()),
  };
}

/** 將本地日期與 24 小時制時分轉為 ISO 字串；任一欄位缺漏或日期無效時回傳 undefined。 */
export function toFlightDateTimeIso(parts: FlightDateTimeParts): string | undefined {
  if (!parts.date || !parts.hour || !parts.minute) return undefined;
  const d = new Date(`${parts.date}T${parts.hour}:${parts.minute}:00`);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString();
}

/** 以本地時區固定 24 小時制 (`00:00`–`23:59`) 格式化時間；無效或空值回傳 `--:--`。 */
export function formatFlightTime24h(iso: string | undefined): string {
  const d = parseValidDate(iso);
  if (!d) return '--:--';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
