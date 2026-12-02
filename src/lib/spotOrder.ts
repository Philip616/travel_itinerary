import type { SpotItem } from '@/types/travel';

/**
 * 新地點要接在一天最後面時應使用的 sort_order。
 * 用「最大值 + 1」而非「數量」：刪除過地點後數量可能和既有排序值撞號。
 */
export function nextSortOrder(spots: Pick<SpotItem, 'sort_order'>[]): number {
  if (spots.length === 0) return 0;
  return Math.max(...spots.map((s) => s.sort_order)) + 1;
}
