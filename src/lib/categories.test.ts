import { expect, test } from 'vitest';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  collectCustomCategories,
  getCategoryMeta,
  resolveCategoryInput,
} from '@/lib/categories';

test('OTHER 顯示為「其他備註」，不會落回熱門景點', () => {
  expect(getCategoryMeta('OTHER').label).toBe('其他備註');
});

test('五個內建類別名稱統一', () => {
  expect(CATEGORY_ORDER.map((key) => CATEGORY_META[key].label)).toEqual([
    '熱門景點',
    '美食餐廳',
    '購物採買',
    '交通移動',
    '其他備註',
  ]);
});

test('自訂類別顯示自身名稱，空值或純空白退回熱門景點', () => {
  expect(getCategoryMeta('咖啡廳').label).toBe('咖啡廳');
  expect(getCategoryMeta('  溫泉  ').label).toBe('溫泉');
  expect(getCategoryMeta('')).toBe(CATEGORY_META.ATTRACTION);
  expect(getCategoryMeta('   ')).toBe(CATEGORY_META.ATTRACTION);
});

test('resolveCategoryInput: 正規化空白、對應內建類別並限制長度', () => {
  expect(resolveCategoryInput('')).toBeNull();
  expect(resolveCategoryInput('   ')).toBeNull();
  expect(resolveCategoryInput('美食餐廳')).toBe('FOOD');
  expect(resolveCategoryInput('food')).toBe('FOOD');
  expect(resolveCategoryInput('  咖啡廳  ')).toBe('咖啡廳');
  expect(resolveCategoryInput('1234567890123456789012345')).toBe('12345678901234567890');
});

test('collectCustomCategories: 合併並去重，排除內建與空值', () => {
  expect(
    collectCustomCategories(
      ['ATTRACTION', '咖啡廳', 'FOOD', '溫泉', '咖啡廳', ''],
      ['溫泉', '美術館', 'OTHER', '  ']
    )
  ).toEqual(['溫泉', '美術館', '咖啡廳']);
});
