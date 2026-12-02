import type { SpotItem } from '@/types/travel';

/**
 * 新地點要接在一天最後面時應使用的 sort_order。
 * 用「最大值 + 1」而非「數量」：刪除過地點後數量可能和既有排序值撞號。
 */
export function nextSortOrder(spots: Pick<SpotItem, 'sort_order'>[]): number {
  if (spots.length === 0) return 0;
  return Math.max(...spots.map((s) => s.sort_order)) + 1;
}

interface DayWithSpots {
  id: string;
  spots: SpotItem[];
}

/**
 * 把地點搬到另一天，接在目標天最後面（不改動傳入的陣列）。
 * 找不到地點、目標天不存在、或地點已在目標天時回傳 null。
 */
export function moveSpotToDay<D extends DayWithSpots>(
  days: D[],
  spotId: string,
  targetDayId: string,
): { days: D[]; movedSpot: SpotItem } | null {
  const sourceDay = days.find((d) => d.spots.some((s) => s.id === spotId));
  const targetDay = days.find((d) => d.id === targetDayId);
  if (!sourceDay || !targetDay || sourceDay.id === targetDay.id) return null;

  const spot = sourceDay.spots.find((s) => s.id === spotId);
  if (!spot) return null;

  const movedSpot: SpotItem = {
    ...spot,
    day_id: targetDayId,
    sort_order: nextSortOrder(targetDay.spots),
  };

  return {
    movedSpot,
    days: days.map((day) => {
      if (day.id === sourceDay.id) return { ...day, spots: day.spots.filter((s) => s.id !== spotId) };
      if (day.id === targetDayId) return { ...day, spots: [...day.spots, movedSpot] };
      return day;
    }),
  };
}

/**
 * 同一天內把 activeId 拖到 overId 的位置（不改動傳入的陣列）。
 * 回傳重編為 0..n-1 的新清單，以及 sort_order 有變動、需要寫回雲端的地點。
 * 放回原位或 id 不存在時回傳 null。
 */
export function reorderSpots(
  spots: SpotItem[],
  activeId: string,
  overId: string,
): { spots: SpotItem[]; changes: { id: string; sort_order: number }[] } | null {
  const from = spots.findIndex((s) => s.id === activeId);
  const to = spots.findIndex((s) => s.id === overId);
  if (from === -1 || to === -1 || from === to) return null;

  const moved = [...spots];
  const [item] = moved.splice(from, 1);
  moved.splice(to, 0, item);

  const changes: { id: string; sort_order: number }[] = [];
  const reordered = moved.map((spot, index) => {
    if (spot.sort_order === index) return spot;
    changes.push({ id: spot.id, sort_order: index });
    return { ...spot, sort_order: index };
  });

  return { spots: reordered, changes };
}
