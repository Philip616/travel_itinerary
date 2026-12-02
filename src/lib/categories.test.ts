import { expect, test } from 'vitest';
import { CATEGORY_META, CATEGORY_ORDER, getCategoryMeta } from '@/lib/categories';

test('OTHER 顯示為「其他備註」，不會落回熱門景點', () => {
  expect(getCategoryMeta('OTHER').label).toBe('其他備註');
});

test('五個類別名稱統一', () => {
  expect(CATEGORY_ORDER.map((key) => CATEGORY_META[key].label)).toEqual([
    '熱門景點',
    '美食餐廳',
    '購物採買',
    '交通移動',
    '其他備註',
  ]);
});

test('非預期的類別值退回熱門景點', () => {
  expect(getCategoryMeta('UNKNOWN')).toBe(CATEGORY_META.ATTRACTION);
});
