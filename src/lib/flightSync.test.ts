import { expect, test } from 'vitest';
import {
  buildFlightInsertPayload,
  buildFlightUpdatePayload,
  createAsyncQueue,
  createLatestFetchGuard,
  generateUuid,
} from '@/lib/flightSync';
import type { Flight } from '@/types/travel';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test('generateUuid: returns valid unique UUID v4 strings', () => {
  const a = generateUuid();
  const b = generateUuid();
  expect(a).toMatch(UUID_V4_REGEX);
  expect(b).toMatch(UUID_V4_REGEX);
  expect(a).not.toBe(b);
});

test('buildFlightInsertPayload: keeps id and converts undefined fields to empty string / null', () => {
  const flight: Flight = {
    id: '11111111-1111-4111-8111-111111111111',
    trip_id: 'trip-1',
    member_name: 'Alex',
    flight_type: 'RETURN',
    flight_number: undefined,
    departure_airport: 'NRT',
    arrival_airport: undefined,
    departure_time: undefined,
    arrival_time: '2026-05-10T10:00:00.000Z',
    terminal: undefined,
    note: undefined,
    created_at: '2026-05-01T00:00:00.000Z',
  };

  expect(buildFlightInsertPayload('trip-1', flight)).toEqual({
    id: '11111111-1111-4111-8111-111111111111',
    trip_id: 'trip-1',
    member_name: 'Alex',
    flight_type: 'RETURN',
    flight_number: '',
    departure_airport: 'NRT',
    arrival_airport: '',
    departure_time: null,
    arrival_time: '2026-05-10T10:00:00.000Z',
    terminal: '',
    note: '',
  });
});

test('buildFlightUpdatePayload: clears omitted optional fields with empty string / null', () => {
  expect(
    buildFlightUpdatePayload({
      member_name: 'Alex',
      flight_type: 'DEPARTURE',
      flight_number: undefined,
      departure_airport: 'TPE',
      arrival_airport: undefined,
      departure_time: undefined,
      arrival_time: undefined,
      terminal: undefined,
      note: undefined,
    })
  ).toEqual({
    member_name: 'Alex',
    flight_type: 'DEPARTURE',
    flight_number: '',
    departure_airport: 'TPE',
    arrival_airport: '',
    departure_time: null,
    arrival_time: null,
    terminal: '',
    note: '',
  });
});

test('createAsyncQueue: preserves FIFO order even when earlier task is slower and tracks pending count', async () => {
  const queue = createAsyncQueue();
  const order: string[] = [];

  expect(queue.getPendingCount()).toBe(0);

  const slowInsert = queue.enqueue(async () => {
    await new Promise((r) => setTimeout(r, 40));
    order.push('insert');
    return 'inserted';
  });

  const fastDelete = queue.enqueue(async () => {
    await new Promise((r) => setTimeout(r, 5));
    order.push('delete');
    return 'deleted';
  });

  expect(queue.getPendingCount()).toBe(2);

  const [r1, r2] = await Promise.all([slowInsert, fastDelete]);
  expect(r1).toBe('inserted');
  expect(r2).toBe('deleted');
  expect(order).toEqual(['insert', 'delete']);
  expect(queue.getPendingCount()).toBe(0);
});

test('createAsyncQueue: continues processing subsequent tasks after a failure', async () => {
  const queue = createAsyncQueue();

  const failing = queue.enqueue(async () => {
    throw new Error('boom');
  });
  const succeeding = queue.enqueue(async () => 'ok');

  await expect(failing).rejects.toThrow('boom');
  await expect(succeeding).resolves.toBe('ok');
  expect(queue.getPendingCount()).toBe(0);
});

test('createLatestFetchGuard: invalidates stale fetch sequence numbers', () => {
  const guard = createLatestFetchGuard();
  const seq1 = guard.next();
  const seq2 = guard.next();

  expect(guard.isLatest(seq1)).toBe(false);
  expect(guard.isLatest(seq2)).toBe(true);
});
