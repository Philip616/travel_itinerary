import { expect, test } from 'vitest';
import {
  EMPTY_FLIGHT_DATE_TIME,
  formatFlightTime24h,
  parseFlightDateTime,
  toFlightDateTimeIso,
} from '@/lib/flightTime';

test('parseFlightDateTime: empty or invalid → empty parts', () => {
  expect(parseFlightDateTime(undefined)).toEqual(EMPTY_FLIGHT_DATE_TIME);
  expect(parseFlightDateTime('')).toEqual(EMPTY_FLIGHT_DATE_TIME);
  expect(parseFlightDateTime('not-a-date')).toEqual(EMPTY_FLIGHT_DATE_TIME);
});

test('parseFlightDateTime: parses midnight, afternoon, and late night in local time', () => {
  const cases = [
    { date: '2026-05-10', hour: '00', minute: '05' },
    { date: '2026-05-10', hour: '14', minute: '35' },
    { date: '2026-05-10', hour: '23', minute: '59' },
  ];

  for (const parts of cases) {
    const iso = new Date(`${parts.date}T${parts.hour}:${parts.minute}:00`).toISOString();
    expect(parseFlightDateTime(iso)).toEqual(parts);
  }
});

test('toFlightDateTimeIso: returns undefined when any part is missing or invalid', () => {
  expect(toFlightDateTimeIso(EMPTY_FLIGHT_DATE_TIME)).toBeUndefined();
  expect(toFlightDateTimeIso({ date: '2026-05-10', hour: '', minute: '' })).toBeUndefined();
  expect(toFlightDateTimeIso({ date: '2026-05-10', hour: '14', minute: '' })).toBeUndefined();
  expect(toFlightDateTimeIso({ date: '', hour: '14', minute: '30' })).toBeUndefined();
  expect(toFlightDateTimeIso({ date: '2026-99-99', hour: '14', minute: '30' })).toBeUndefined();
});

test('toFlightDateTimeIso and parseFlightDateTime round-trip', () => {
  const cases = [
    { date: '2026-01-01', hour: '00', minute: '00' },
    { date: '2026-07-15', hour: '13', minute: '45' },
    { date: '2026-12-31', hour: '23', minute: '59' },
  ];

  for (const parts of cases) {
    const iso = toFlightDateTimeIso(parts);
    expect(iso).toBeTruthy();
    expect(parseFlightDateTime(iso)).toEqual(parts);
  }
});

test('formatFlightTime24h: empty or invalid → --:--', () => {
  expect(formatFlightTime24h(undefined)).toBe('--:--');
  expect(formatFlightTime24h('')).toBe('--:--');
  expect(formatFlightTime24h('invalid')).toBe('--:--');
});

test('formatFlightTime24h: formats midnight as 00:xx and afternoon/night in 24h', () => {
  const midnightIso = new Date('2026-05-10T00:05:00').toISOString();
  const afternoonIso = new Date('2026-05-10T14:35:00').toISOString();
  const lateIso = new Date('2026-05-10T23:59:00').toISOString();

  expect(formatFlightTime24h(midnightIso)).toBe('00:05');
  expect(formatFlightTime24h(afternoonIso)).toBe('14:35');
  expect(formatFlightTime24h(lateIso)).toBe('23:59');
});
