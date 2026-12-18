import type { Flight } from '@/types/travel';

/**
 * 產生標準 RFC-4122 v4 UUID，確保樂觀新增的航班 ID 即可直接作為 PostgreSQL uuid 主鍵，
 * 避免立即編輯或刪除時因非 UUID 字串導致資料庫操作失敗。
 */
export function generateUuid(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * 組裝新增航班的資料庫 payload（含前端產生的 UUID 主鍵）。
 */
export function buildFlightInsertPayload(tripId: string, flight: Flight) {
  return {
    id: flight.id,
    trip_id: tripId,
    member_name: flight.member_name,
    flight_type: flight.flight_type,
    flight_number: flight.flight_number ?? '',
    departure_airport: flight.departure_airport ?? '',
    arrival_airport: flight.arrival_airport ?? '',
    departure_time: flight.departure_time ?? null,
    arrival_time: flight.arrival_time ?? null,
    terminal: flight.terminal ?? '',
    note: flight.note ?? '',
  };
}

/**
 * 組裝更新航班的資料庫 payload。
 * 將清空的文字欄位轉為 ''、時間欄位轉為 null，避免 undefined 被 PostgREST 略過而無法清除舊值。
 */
export function buildFlightUpdatePayload(flightData: Partial<Flight>) {
  return {
    member_name: flightData.member_name,
    flight_type: flightData.flight_type,
    flight_number: flightData.flight_number ?? '',
    departure_airport: flightData.departure_airport ?? '',
    arrival_airport: flightData.arrival_airport ?? '',
    departure_time: flightData.departure_time ?? null,
    arrival_time: flightData.arrival_time ?? null,
    terminal: flightData.terminal ?? '',
    note: flightData.note ?? '',
  };
}

/**
 * 建立 FIFO 非同步任務佇列，讓同一旅程的航班寫入（新增／更新／刪除）依序執行，
 * 避免快速操作時 HTTP 請求在網路層亂序抵達資料庫。
 */
export function createAsyncQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  let pendingCount = 0;

  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      pendingCount += 1;
      const run = tail.then(task, task);
      tail = run.then(
        () => undefined,
        () => undefined
      );
      return run.finally(() => {
        pendingCount -= 1;
      });
    },
    getPendingCount(): number {
      return pendingCount;
    },
  };
}

/**
 * 建立最新請求序號守衛，丟棄較早發起卻較晚回傳的 fetchFullTrip 結果，
 * 防止舊快照覆蓋剛更新的狀態。
 */
export function createLatestFetchGuard() {
  let latestSeq = 0;

  return {
    next(): number {
      latestSeq += 1;
      return latestSeq;
    },
    isLatest(seq: number): boolean {
      return seq === latestSeq;
    },
  };
}
