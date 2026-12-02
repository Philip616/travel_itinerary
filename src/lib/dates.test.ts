import { expect, test } from 'vitest';
import { syncEndDate } from '@/lib/dates';

test('第二個日期是空的：帶入第一個日期', () => {
  expect(syncEndDate('2027-03-15', '')).toBe('2027-03-15');
  expect(syncEndDate('2027-03-15T10:00', '')).toBe('2027-03-15T10:00');
});

test('第二個日期早於第一個：跟上第一個', () => {
  expect(syncEndDate('2027-03-16', '2027-03-15')).toBe('2027-03-16');
  expect(syncEndDate('2027-03-16T09:00', '2027-03-15T14:00')).toBe('2027-03-16T09:00');
});

test('第二個日期合理：不覆寫', () => {
  expect(syncEndDate('2027-03-15', '2027-03-20')).toBe('2027-03-20');
  expect(syncEndDate('2027-03-15T09:00', '2027-03-15T14:00')).toBe('2027-03-15T14:00');
  expect(syncEndDate('2027-03-15', '2027-03-15')).toBe('2027-03-15');
});

test('第一個日期被清空：第二個保持不變', () => {
  expect(syncEndDate('', '2027-03-20')).toBe('2027-03-20');
  expect(syncEndDate('', '')).toBe('');
});
