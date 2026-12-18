import { expect, test } from 'vitest';
import { addDaysToDate, diffDaysInclusive, syncEndDate } from '@/lib/dates';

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

test('addDaysToDate：跨月、跨年、閏年與負偏移', () => {
  expect(addDaysToDate('2027-01-30', 2)).toBe('2027-02-01');
  expect(addDaysToDate('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDaysToDate('2028-02-28', 1)).toBe('2028-02-29');
  expect(addDaysToDate('2028-03-01', -1)).toBe('2028-02-29');
  expect(addDaysToDate('2027-03-15', 0)).toBe('2027-03-15');
  expect(addDaysToDate('invalid', 1)).toBe('');
  expect(addDaysToDate('2027-02-30', 1)).toBe('');
});

test('diffDaysInclusive：同日、跨日、倒序與無效格式', () => {
  expect(diffDaysInclusive('2027-03-15', '2027-03-15')).toBe(1);
  expect(diffDaysInclusive('2027-03-15', '2027-03-19')).toBe(5);
  expect(diffDaysInclusive('2028-02-28', '2028-03-01')).toBe(3);
  expect(diffDaysInclusive('2027-03-16', '2027-03-15')).toBe(0);
  expect(diffDaysInclusive('bad', '2027-03-15')).toBe(0);
});
