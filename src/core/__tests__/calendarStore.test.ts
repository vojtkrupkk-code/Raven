import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDateCs,
  getEventsForDate,
  getMonthGrid,
  getUpcomingEvents,
  sortEvents,
  type CalendarEvent,
} from '../calendarStore.ts';

test('getMonthGrid generates a 42-day Monday-first Czech month grid', () => {
  // June 2026 starts on Monday (2026-06-01)
  const grid = getMonthGrid(2026, 5, '2026-06-15');
  assert.equal(grid.length, 42);
  assert.equal(grid[0].isoDate, '2026-06-01');
  assert.equal(grid[0].isCurrentMonth, true);
  assert.equal(grid.find((c) => c.isoDate === '2026-06-15')?.isToday, true);

  // May 2026 starts on Friday (2026-05-01), so grid starts Monday 2026-04-27
  const mayGrid = getMonthGrid(2026, 4, '2026-05-10');
  assert.equal(mayGrid.length, 42);
  assert.equal(mayGrid[0].isoDate, '2026-04-27');
  assert.equal(mayGrid[0].isCurrentMonth, false);
});

test('sortEvents, getEventsForDate, and getUpcomingEvents work deterministically', () => {
  const sample: CalendarEvent[] = [
    {
      id: '3',
      title: 'Večerní běh',
      date: '2026-06-15',
      startTime: '18:00',
      color: 'emerald',
      createdAt: 3,
    },
    {
      id: '1',
      title: 'Celodenní dovolená',
      date: '2026-06-15',
      allDay: true,
      color: 'sky',
      createdAt: 1,
    },
    {
      id: '2',
      title: 'Ranní schůzka',
      date: '2026-06-15',
      startTime: '09:30',
      color: 'indigo',
      createdAt: 2,
    },
    {
      id: '4',
      title: 'Minulá akce',
      date: '2026-06-01',
      startTime: '12:00',
      color: 'amber',
      createdAt: 4,
    },
  ];

  const dayEvents = getEventsForDate(sample, '2026-06-15');
  assert.deepEqual(
    dayEvents.map((e) => e.id),
    ['1', '2', '3']
  );

  const upcoming = getUpcomingEvents(sample, '2026-06-15', 10);
  assert.equal(upcoming.length, 3);
  assert.equal(sortEvents(sample)[0].id, '4');
});

test('formatDateCs outputs natural Czech date string', () => {
  const formatted = formatDateCs('2026-06-01');
  assert.match(formatted, /1\. června 2026/);
});
