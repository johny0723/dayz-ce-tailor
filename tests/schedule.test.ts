import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectSet, upcoming, validateSchedule } from '../src/core/schedule';
import type { Schedule } from '../src/core/model';
const schedule: Schedule = { timezone: 'Europe/Warsaw',fallback: 'base',windows: [{ id: 'night',setId: 'night-set',days: [1],start: '22:00',end: '02:00',priority: 1,dateFrom: '2026-12-14',dateTo: '2026-12-14' }] };
test('midnight uses the starting weekday and date; end is exclusive', () => {
  validateSchedule(schedule,['base','night-set']);
  assert.equal(selectSet(schedule,new Date('2026-12-14T21:00:00Z')).setId,'night-set');
  assert.equal(selectSet(schedule,new Date('2026-12-15T00:59:00Z')).setId,'night-set');
  assert.equal(selectSet(schedule,new Date('2026-12-15T01:00:00Z')).setId,'base');
  assert.equal(selectSet(schedule,new Date('2026-12-21T21:00:00Z')).setId,'base');
});
test('Sunday to Monday crossing and gaps without fallback', () => {
  const sunday: Schedule = { timezone: 'UTC',windows: [{ id: 's',setId: 's',days: [0],start: '23:00',end: '01:00',priority: 1 }] };
  assert.equal(selectSet(sunday,new Date('2026-12-14T00:59:00Z')).setId,'s');
  assert.equal(selectSet(sunday,new Date('2026-12-14T01:00:00Z')).setId,undefined);
});
test('equal priorities report collision, higher priority selects exactly one set', () => {
  const base = { ...schedule,windows: [...schedule.windows,{ ...schedule.windows[0],id: 'second',setId: 'second' }] };
  assert.deepEqual(selectSet(base,new Date('2026-12-14T21:30:00Z')).conflict,['night','second']);
  base.windows[1].priority = 2;
  assert.equal(selectSet(base,new Date('2026-12-14T21:30:00Z')).setId,'second');
});
test('DST skipped minutes never activate, repeated minutes activate twice', () => {
  const dst: Schedule = { timezone: 'Europe/Warsaw',windows: [{ id: 'dst',setId: 's',days: [0],start: '02:15',end: '02:45',priority: 1 }] };
  assert.equal(selectSet(dst,new Date('2026-03-29T01:20:00Z')).setId,undefined);
  assert.equal(selectSet(dst,new Date('2026-10-25T00:20:00Z')).setId,'s');
  assert.equal(selectSet(dst,new Date('2026-10-25T01:20:00Z')).setId,'s');
});
test('calendar finds actual instants and invalid schedules fail validation', () => {
  const changes = upcoming(schedule,new Date('2026-12-14T20:30:00Z'),5);
  assert.deepEqual(changes.map(item => [item.at,item.setId]),[['2026-12-14T20:30:00.000Z','base'],['2026-12-14T21:00:00.000Z','night-set'],['2026-12-15T01:00:00.000Z','base']]);
  assert.throws(() => validateSchedule({ ...schedule,timezone: 'Invalid/Zone' },['base','night-set']));
  assert.throws(() => validateSchedule({ ...schedule,windows: [{ ...schedule.windows[0],end: '22:00' }] },['base','night-set']));
  assert.throws(() => validateSchedule(schedule,[]));
});
