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
