import { expect, test } from 'vitest';
import { nextSortOrder } from '@/lib/spotOrder';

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
