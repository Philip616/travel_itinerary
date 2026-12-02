import { expect, test } from 'vitest';
import { moveSpotToDay, nextSortOrder, reorderSpots } from '@/lib/spotOrder';
import type { SpotItem } from '@/types/travel';

test('空的一天從 0 開始', () => {
  expect(nextSortOrder([])).toBe(0);
});

test('接在當天最大排序值之後', () => {
  expect(nextSortOrder([{ sort_order: 0 }, { sort_order: 1 }, { sort_order: 2 }])).toBe(3);
});

test('刪除過地點後不會和既有排序值撞號', () => {
  // 原本 0, 1, 2，刪掉 0 後剩 1, 2；用數量 (2) 會撞號
  expect(nextSortOrder([{ sort_order: 1 }, { sort_order: 2 }])).toBe(3);
});

test('舊資料排序值全為 0 時仍排在最後', () => {
  expect(nextSortOrder([{ sort_order: 0 }, { sort_order: 0 }])).toBe(1);
});

function spot(id: string, dayId: string, sortOrder: number): SpotItem {
  return {
    id,
    day_id: dayId,
    title: id,
    category: 'ATTRACTION',
    sort_order: sortOrder,
    created_at: '2026-01-01T00:00:00Z',
    votes: [{ id: `v-${id}`, spot_id: id, member_name: 'A', vote_type: 'UP', created_at: '' }],
    comments: [],
  };
}

const days = () => [
  { id: 'd1', spots: [spot('a', 'd1', 0), spot('b', 'd1', 1)] },
  { id: 'd2', spots: [] as SpotItem[] },
  { id: 'd3', spots: [spot('c', 'd3', 0), spot('d', 'd3', 4)] },
];

test('搬移：從來源天移除、接到目標天最後，排序值為目標天最大值 + 1', () => {
  const result = moveSpotToDay(days(), 'a', 'd3');
  expect(result).not.toBeNull();
  if (!result) return;
  expect(result.days[0].spots.map((s) => s.id)).toEqual(['b']);
  expect(result.days[2].spots.map((s) => s.id)).toEqual(['c', 'd', 'a']);
  expect(result.movedSpot).toMatchObject({ id: 'a', day_id: 'd3', sort_order: 5 });
});

test('搬移：投票、留言跟著地點走', () => {
  const result = moveSpotToDay(days(), 'a', 'd2');
  expect(result?.days[1].spots[0].votes).toHaveLength(1);
});

test('搬移：搬到空的一天時排序值為 0', () => {
  expect(moveSpotToDay(days(), 'b', 'd2')?.movedSpot.sort_order).toBe(0);
});

test('搬移：不改動原本的陣列', () => {
  const original = days();
  moveSpotToDay(original, 'a', 'd3');
  expect(original[0].spots.map((s) => s.id)).toEqual(['a', 'b']);
  expect(original[2].spots).toHaveLength(2);
});

test('搬移：找不到地點、目標天不存在、或已在目標天時回傳 null', () => {
  expect(moveSpotToDay(days(), 'zzz', 'd2')).toBeNull();
  expect(moveSpotToDay(days(), 'a', 'd9')).toBeNull();
  expect(moveSpotToDay(days(), 'a', 'd1')).toBeNull();
});

const ids = (spots: SpotItem[]) => spots.map((s) => s.id);

test('排序：往後拖，排序值重編為 0..n-1，只回報有變動的', () => {
  const spots = [spot('a', 'd1', 0), spot('b', 'd1', 1), spot('c', 'd1', 2), spot('d', 'd1', 3)];
  const result = reorderSpots(spots, 'a', 'c');
  expect(result).not.toBeNull();
  if (!result) return;
  expect(ids(result.spots)).toEqual(['b', 'c', 'a', 'd']);
  expect(result.spots.map((s) => s.sort_order)).toEqual([0, 1, 2, 3]);
  expect(result.changes).toEqual([
    { id: 'b', sort_order: 0 },
    { id: 'c', sort_order: 1 },
    { id: 'a', sort_order: 2 },
  ]);
});

test('排序：往前拖', () => {
  const spots = [spot('a', 'd1', 0), spot('b', 'd1', 1), spot('c', 'd1', 2)];
  expect(ids(reorderSpots(spots, 'c', 'a')?.spots ?? [])).toEqual(['c', 'a', 'b']);
});

test('排序：舊資料排序值全為 0 時，所有位置不對的都會寫回', () => {
  const spots = [spot('a', 'd1', 0), spot('b', 'd1', 0), spot('c', 'd1', 0)];
  const result = reorderSpots(spots, 'c', 'b');
  expect(ids(result?.spots ?? [])).toEqual(['a', 'c', 'b']);
  expect(result?.changes).toEqual([
    { id: 'c', sort_order: 1 },
    { id: 'b', sort_order: 2 },
  ]);
});

test('排序：放回原位或 id 不存在時回傳 null', () => {
  const spots = [spot('a', 'd1', 0), spot('b', 'd1', 1)];
  expect(reorderSpots(spots, 'a', 'a')).toBeNull();
  expect(reorderSpots(spots, 'a', 'zzz')).toBeNull();
  expect(reorderSpots(spots, 'zzz', 'a')).toBeNull();
});

test('排序：不改動原本的陣列', () => {
  const spots = [spot('a', 'd1', 0), spot('b', 'd1', 1)];
  reorderSpots(spots, 'a', 'b');
  expect(ids(spots)).toEqual(['a', 'b']);
  expect(spots[0].sort_order).toBe(0);
});
