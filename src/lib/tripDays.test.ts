import { expect, test } from 'vitest';
import { MAX_TRIP_DAYS } from '@/lib/dates';
import {
  appendTripDay,
  reconcileTripDays,
  removeTripDay,
  syncDefaultDayTheme,
  type DayWithSpots,
} from '@/lib/tripDays';
import type { SpotItem } from '@/types/travel';

function makeSpot(id: string, dayId: string, sortOrder: number): SpotItem {
  return {
    id,
    day_id: dayId,
    title: `Spot ${id}`,
    category: 'ATTRACTION',
    sort_order: sortOrder,
    created_at: '2026-01-01T00:00:00Z',
    votes: [{ id: `v-${id}`, spot_id: id, member_name: 'Alice', vote_type: 'UP', created_at: '' }],
    comments: [{ id: `c-${id}`, spot_id: id, member_name: 'Bob', content: 'Nice', created_at: '' }],
  };
}

function makeDay(dayNumber: number, date: string, theme?: string, spots: SpotItem[] = []): DayWithSpots {
  return {
    id: `day-${dayNumber}`,
    trip_id: 'trip-1',
    day_number: dayNumber,
    date,
    theme: theme ?? `第 ${dayNumber} 天行程`,
    created_at: '2026-01-01T00:00:00Z',
    spots,
  };
}

test('syncDefaultDayTheme：僅同步系統預設主題，保留自訂與空主題', () => {
  expect(syncDefaultDayTheme('第 3 天行程', 2)).toBe('第 2 天行程');
  expect(syncDefaultDayTheme('淺草雷門巡禮', 2)).toBe('淺草雷門巡禮');
  expect(syncDefaultDayTheme('', 2)).toBe('');
  expect(syncDefaultDayTheme(undefined, 2)).toBeUndefined();
});

test('appendTripDay：新增一天並更新結束日期，達上限時拒絕', () => {
  const days = [
    makeDay(1, '2026-05-01'),
    makeDay(2, '2026-05-02'),
  ];
  let seq = 0;
  const result = appendTripDay('trip-1', '2026-05-01', days, () => `new-uuid-${++seq}`, '2026-01-02T00:00:00Z');
  expect(result).not.toBeNull();
  if (!result) return;

  expect(result.startDate).toBe('2026-05-01');
  expect(result.endDate).toBe('2026-05-03');
  expect(result.days).toHaveLength(3);
  expect(result.days[2]).toMatchObject({
    id: 'new-uuid-1',
    day_number: 3,
    date: '2026-05-03',
    theme: '第 3 天行程',
    spots: [],
  });
  expect(result.insertedDays).toHaveLength(1);
  expect(result.updatedDays).toEqual([]);
  expect(days).toHaveLength(2);

  const fullDays = Array.from({ length: MAX_TRIP_DAYS }, (_, i) => makeDay(i + 1, '2026-05-01'));
  expect(appendTripDay('trip-1', '2026-05-01', fullDays)).toBeNull();
});

test('removeTripDay：刪除中間空白天會重編天數、日期與預設主題，並保留自訂主題', () => {
  const days = [
    makeDay(1, '2026-05-01', '第 1 天行程'),
    makeDay(2, '2026-05-02', '第 2 天行程'),
    makeDay(3, '2026-05-03', '第 3 天行程'),
    makeDay(4, '2026-05-04', '最後一天購物'),
  ];
  const result = removeTripDay('2026-05-01', days, 'day-2');
  expect(result).not.toBeNull();
  if (!result) return;

  expect(result.endDate).toBe('2026-05-03');
  expect(result.deletedDayIds).toEqual(['day-2']);
  expect(result.movedSpots).toEqual([]);
  expect(result.days.map((d) => ({ id: d.id, n: d.day_number, date: d.date, theme: d.theme }))).toEqual([
    { id: 'day-1', n: 1, date: '2026-05-01', theme: '第 1 天行程' },
    { id: 'day-3', n: 2, date: '2026-05-02', theme: '第 2 天行程' },
    { id: 'day-4', n: 3, date: '2026-05-03', theme: '最後一天購物' },
  ]);
  expect(result.updatedDays).toEqual([
    { id: 'day-3', day_number: 2, date: '2026-05-02', theme: '第 2 天行程' },
    { id: 'day-4', day_number: 3, date: '2026-05-03', theme: '最後一天購物' },
  ]);
});

test('removeTripDay：只剩一天或目標不存在時回傳 null', () => {
  const single = [makeDay(1, '2026-05-01')];
  expect(removeTripDay('2026-05-01', single, 'day-1')).toBeNull();
  expect(removeTripDay('2026-05-01', [makeDay(1, '2026-05-01'), makeDay(2, '2026-05-02')], 'missing')).toBeNull();
});

test('removeTripDay：刪除有景點的中間天或最後一天，景點與投票留言會接到新的最後一天', () => {
  const days = [
    makeDay(1, '2026-05-01', undefined, [makeSpot('s1', 'day-1', 0)]),
    makeDay(2, '2026-05-02', undefined, [makeSpot('s2', 'day-2', 0), makeSpot('s3', 'day-2', 1)]),
    makeDay(3, '2026-05-03', undefined, [makeSpot('s4', 'day-3', 4)]),
  ];

  // 刪除中間天 day-2：s2, s3 移到新最後一天 day-3（接在 s4 sort_order=4 之後）
  const midResult = removeTripDay('2026-05-01', days, 'day-2');
  expect(midResult).not.toBeNull();
  if (midResult) {
    expect(midResult.movedSpots).toEqual([
      { id: 's2', day_id: 'day-3', sort_order: 5 },
      { id: 's3', day_id: 'day-3', sort_order: 6 },
    ]);
    const lastSpots = midResult.days[1].spots;
    expect(lastSpots.map((s) => s.id)).toEqual(['s4', 's2', 's3']);
    expect(lastSpots[1].votes).toHaveLength(1);
    expect(lastSpots[1].comments).toHaveLength(1);
  }

  // 刪除最後一天 day-3：s4 移到新的最後一天 day-2
  const lastResult = removeTripDay('2026-05-01', days, 'day-3');
  expect(lastResult).not.toBeNull();
  if (lastResult) {
    expect(lastResult.endDate).toBe('2026-05-02');
    expect(lastResult.movedSpots).toEqual([{ id: 's4', day_id: 'day-2', sort_order: 2 }]);
    expect(lastResult.days[1].spots.map((s) => s.id)).toEqual(['s2', 's3', 's4']);
  }

  // 不可變性驗證
  expect(days[2].spots.map((s) => s.id)).toEqual(['s4']);
});

test('reconcileTripDays：平移出發日（天數不變）僅更新日期', () => {
  const days = [
    makeDay(1, '2026-05-01', '淺草'),
    makeDay(2, '2026-05-02', '第 2 天行程'),
  ];
  const result = reconcileTripDays('trip-1', '2026-06-10', '2026-06-11', days);
  expect(result).not.toBeNull();
  if (!result) return;

  expect(result.insertedDays).toEqual([]);
  expect(result.deletedDayIds).toEqual([]);
  expect(result.movedSpots).toEqual([]);
  expect(result.days.map((d) => d.date)).toEqual(['2026-06-10', '2026-06-11']);
  expect(result.updatedDays).toEqual([
    { id: 'day-1', day_number: 1, date: '2026-06-10', theme: '淺草' },
    { id: 'day-2', day_number: 2, date: '2026-06-11', theme: '第 2 天行程' },
  ]);
});

test('reconcileTripDays：延長天數會補建新天；縮短多天會依序搬移所有被刪天數景點至最後一天', () => {
  const days = [
    makeDay(1, '2026-05-01', undefined, [makeSpot('s1', 'day-1', 2)]),
    makeDay(2, '2026-05-02', undefined, [makeSpot('s2', 'day-2', 0)]),
    makeDay(3, '2026-05-03', undefined, [makeSpot('s3', 'day-3', 0), makeSpot('s4', 'day-3', 1)]),
  ];

  // 延長到 5 天
  let seq = 0;
  const extended = reconcileTripDays('trip-1', '2026-05-01', '2026-05-05', days, () => `uuid-${++seq}`);
  expect(extended?.days).toHaveLength(5);
  expect(extended?.insertedDays.map((d) => ({ id: d.id, n: d.day_number, date: d.date }))).toEqual([
    { id: 'uuid-1', n: 4, date: '2026-05-04' },
    { id: 'uuid-2', n: 5, date: '2026-05-05' },
  ]);

  // 縮短為 1 天：day-2 與 day-3 的景點都要搬到 day-1
  const shortened = reconcileTripDays('trip-1', '2026-05-01', '2026-05-01', days);
  expect(shortened).not.toBeNull();
  if (!shortened) return;
  expect(shortened.days).toHaveLength(1);
  expect(shortened.deletedDayIds).toEqual(['day-2', 'day-3']);
  expect(shortened.movedSpots).toEqual([
    { id: 's2', day_id: 'day-1', sort_order: 3 },
    { id: 's3', day_id: 'day-1', sort_order: 4 },
    { id: 's4', day_id: 'day-1', sort_order: 5 },
  ]);
  expect(shortened.days[0].spots.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
});

test('reconcileTripDays：超出 1..MAX_TRIP_DAYS 範圍時回傳 null', () => {
  const days = [makeDay(1, '2026-05-01')];
  expect(reconcileTripDays('trip-1', '2026-05-05', '2026-05-01', days)).toBeNull();
  expect(reconcileTripDays('trip-1', '2026-05-01', '2026-07-05', days)).toBeNull();
});
