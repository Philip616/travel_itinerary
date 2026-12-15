import { addDaysToDate, diffDaysInclusive, MAX_TRIP_DAYS } from '@/lib/dates';
import { nextSortOrder } from '@/lib/spotOrder';
import type { ItineraryDay, SpotItem } from '@/types/travel';

export type DayWithSpots = ItineraryDay & { spots: SpotItem[] };

export interface TripDaysMutation {
  startDate: string;
  endDate: string;
  days: DayWithSpots[];
  /** Spots moved from deleted days to the surviving last day (MUST be persisted before deleting days!) */
  movedSpots: { id: string; day_id: string; sort_order: number }[];
  deletedDayIds: string[];
  insertedDays: ItineraryDay[];
  updatedDays: { id: string; day_number: number; date: string; theme?: string }[];
}

const DEFAULT_THEME_RE = /^第\s*\d+\s*天行程$/;

/**
 * 產生符合 PostgreSQL uuid 格式的 v4 識別碼，確保前端樂觀建立的 day.id 可直接寫入雲端。
 */
export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * 重新編號天數時，若該天仍使用系統預設主題「第 X 天行程」，一併更新成新天數，避免顯示錯位。
 */
export function syncDefaultDayTheme(theme: string | undefined, newDayNumber: number): string | undefined {
  if (theme && DEFAULT_THEME_RE.test(theme.trim())) {
    return `第 ${newDayNumber} 天行程`;
  }
  return theme;
}

function sortDays(days: DayWithSpots[]): DayWithSpots[] {
  return [...days].sort((a, b) => a.day_number - b.day_number);
}

function renumberDaysFromStart(
  days: DayWithSpots[],
  baseStartDate: string,
): {
  renumbered: DayWithSpots[];
  updatedDays: { id: string; day_number: number; date: string; theme?: string }[];
} {
  const updatedDays: { id: string; day_number: number; date: string; theme?: string }[] = [];
  const renumbered: DayWithSpots[] = days.map((day, idx) => {
    const dayNumber = idx + 1;
    const date = addDaysToDate(baseStartDate, idx);
    const theme = syncDefaultDayTheme(day.theme, dayNumber);
    if (day.day_number !== dayNumber || day.date !== date || day.theme !== theme) {
      updatedDays.push({ id: day.id, day_number: dayNumber, date, theme });
    }
    return {
      ...day,
      day_number: dayNumber,
      date,
      theme,
      spots: [...day.spots],
    };
  });
  return { renumbered, updatedDays };
}

function moveRemovedSpotsToLastDay(
  removedDays: DayWithSpots[],
  lastDay: DayWithSpots,
): { id: string; day_id: string; sort_order: number }[] {
  const movedSpots: { id: string; day_id: string; sort_order: number }[] = [];
  let order = nextSortOrder(lastDay.spots);

  for (const removedDay of removedDays) {
    for (const spot of removedDay.spots) {
      const sortOrder = order++;
      lastDay.spots.push({
        ...spot,
        day_id: lastDay.id,
        sort_order: sortOrder,
      });
      movedSpots.push({
        id: spot.id,
        day_id: lastDay.id,
        sort_order: sortOrder,
      });
    }
  }

  return movedSpots;
}

/**
 * 在行程最後面新增一天，並更新結束日期。
 */
export function appendTripDay(
  tripId: string,
  startDate: string,
  existingDays: DayWithSpots[],
  createId: () => string = generateUuid,
  nowIso: string = new Date().toISOString(),
): TripDaysMutation | null {
  const sorted = sortDays(existingDays);
  if (sorted.length === 0 || sorted.length >= MAX_TRIP_DAYS) return null;

  const baseStart = startDate || sorted[0].date;
  if (!addDaysToDate(baseStart, 0)) return null;

  const { renumbered, updatedDays } = renumberDaysFromStart(sorted, baseStart);
  const newDayNumber = renumbered.length + 1;
  const newDate = addDaysToDate(baseStart, newDayNumber - 1);
  const newDayMeta: ItineraryDay = {
    id: createId(),
    trip_id: tripId,
    day_number: newDayNumber,
    date: newDate,
    theme: `第 ${newDayNumber} 天行程`,
    created_at: nowIso,
  };

  return {
    startDate: baseStart,
    endDate: newDate,
    days: [...renumbered, { ...newDayMeta, spots: [] }],
    movedSpots: [],
    deletedDayIds: [],
    insertedDays: [newDayMeta],
    updatedDays,
  };
}

/**
 * 刪除指定某一天；其餘天數自動補號與重算日期，被刪當天若有景點則依序接到最後一天末尾。
 */
export function removeTripDay(
  startDate: string,
  existingDays: DayWithSpots[],
  targetDayId: string,
): TripDaysMutation | null {
  const sorted = sortDays(existingDays);
  if (sorted.length <= 1) return null;

  const targetDay = sorted.find((d) => d.id === targetDayId);
  if (!targetDay) return null;

  const baseStart = startDate || sorted[0].date;
  if (!addDaysToDate(baseStart, 0)) return null;

  const surviving = sorted.filter((d) => d.id !== targetDayId);
  const { renumbered, updatedDays } = renumberDaysFromStart(surviving, baseStart);
  const lastDay = renumbered[renumbered.length - 1];
  const movedSpots = moveRemovedSpotsToLastDay([targetDay], lastDay);

  return {
    startDate: baseStart,
    endDate: lastDay.date,
    days: renumbered,
    movedSpots,
    deletedDayIds: [targetDayId],
    insertedDays: [],
    updatedDays,
  };
}

/**
 * 依新的出發與回程日期調整總天數：保留前段天數、補足新增天數、移除多餘天數並把景點移到最後一天。
 */
export function reconcileTripDays(
  tripId: string,
  newStartDate: string,
  newEndDate: string,
  existingDays: DayWithSpots[],
  createId: () => string = generateUuid,
  nowIso: string = new Date().toISOString(),
): TripDaysMutation | null {
  const totalDays = diffDaysInclusive(newStartDate, newEndDate);
  if (totalDays < 1 || totalDays > MAX_TRIP_DAYS) return null;

  const sorted = sortDays(existingDays);
  const kept = sorted.slice(0, totalDays);
  const removed = sorted.slice(totalDays);

  const { renumbered, updatedDays } = renumberDaysFromStart(kept, newStartDate);
  const insertedDays: ItineraryDay[] = [];
  const days = [...renumbered];

  for (let i = days.length; i < totalDays; i++) {
    const dayNumber = i + 1;
    const newDayMeta: ItineraryDay = {
      id: createId(),
      trip_id: tripId,
      day_number: dayNumber,
      date: addDaysToDate(newStartDate, i),
      theme: `第 ${dayNumber} 天行程`,
      created_at: nowIso,
    };
    insertedDays.push(newDayMeta);
    days.push({ ...newDayMeta, spots: [] });
  }

  const lastDay = days[days.length - 1];
  const movedSpots = moveRemovedSpotsToLastDay(removed, lastDay);

  return {
    startDate: newStartDate,
    endDate: newEndDate,
    days,
    movedSpots,
    deletedDayIds: removed.map((d) => d.id),
    insertedDays,
    updatedDays,
  };
}
