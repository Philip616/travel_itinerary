import { expect, test } from 'vitest';
import { formatTimeSlot, parseTimeSlot, validateTimeRange } from '@/lib/timeSlot';

test('parse: empty → empty range', () => {
  expect(parseTimeSlot('')).toEqual({ start: '', end: '' });
  expect(parseTimeSlot(undefined)).toEqual({ start: '', end: '' });
  expect(parseTimeSlot('   ')).toEqual({ start: '', end: '' });
});

test('parse: canonical range and start-only', () => {
  expect(parseTimeSlot('14:00 - 16:30')).toEqual({ start: '14:00', end: '16:30' });
  expect(parseTimeSlot('09:15')).toEqual({ start: '09:15', end: '' });
});

test('parse: tolerant of legacy hand-typed variants', () => {
  expect(parseTimeSlot('9:00-11:30')).toEqual({ start: '09:00', end: '11:30' });
  expect(parseTimeSlot('14:00~16:00')).toEqual({ start: '14:00', end: '16:00' });
  expect(parseTimeSlot('14：00 ～ 16：00')).toEqual({ start: '14:00', end: '16:00' });
  expect(parseTimeSlot('10:00 到 12:00')).toEqual({ start: '10:00', end: '12:00' });
});

test('parse: unparseable legacy text → null (caller keeps original)', () => {
  expect(parseTimeSlot('下午')).toBeNull();
  expect(parseTimeSlot('早上 9 點')).toBeNull();
  expect(parseTimeSlot('25:00')).toBeNull();
  expect(parseTimeSlot('14:00 -')).toBeNull();
  expect(parseTimeSlot('10:00 - 11:00 - 12:00')).toBeNull();
});

test('format', () => {
  expect(formatTimeSlot({ start: '14:00', end: '16:30' })).toBe('14:00 - 16:30');
  expect(formatTimeSlot({ start: '14:00', end: '' })).toBe('14:00');
  expect(formatTimeSlot({ start: '', end: '' })).toBe('');
});

test('round trip', () => {
  for (const v of ['14:00 - 16:30', '08:45', '']) {
    const r = parseTimeSlot(v);
    expect(r).not.toBeNull();
    if (!r) continue;
    expect(formatTimeSlot(r)).toBe(v);
  }
});

test('validate', () => {
  expect(validateTimeRange({ start: '14:00', end: '16:30' })).toBeNull();
  expect(validateTimeRange({ start: '14:00', end: '' })).toBeNull();
  expect(validateTimeRange({ start: '', end: '' })).toBeNull();
  expect(validateTimeRange({ start: '', end: '16:00' })).toBeTruthy();
  expect(validateTimeRange({ start: '16:00', end: '14:00' })).toBeTruthy();
  expect(validateTimeRange({ start: '14:00', end: '14:00' })).toBeTruthy();
});
