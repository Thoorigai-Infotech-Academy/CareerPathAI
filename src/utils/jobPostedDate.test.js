import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLivePostedAge, formatPostedDate } from './jobPostedDate.js';

const now = new Date(2026, 11, 15, 12).getTime();
const dateHoursAgo = (hours) => new Date(now - hours * 60 * 60 * 1000);
const expectedWithWeekday = (date, age) => (
  `${new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date)} • ${age}`
);

test('formats standalone live-job ages without inventing a posting date', () => {
  assert.equal(formatLivePostedAge(null, now), 'Posted recently');
  assert.equal(formatLivePostedAge('not-a-date', now), 'Posted recently');
  assert.equal(formatLivePostedAge(dateHoursAgo(-1).toISOString(), now), 'Posted recently');
  assert.equal(formatLivePostedAge(dateHoursAgo(1).toISOString(), now), 'Today');
  assert.equal(formatLivePostedAge(dateHoursAgo(49).toISOString(), now), '2 days ago');
  assert.equal(formatLivePostedAge(dateHoursAgo(169).toISOString(), now), '1 week ago');
});

test('missing, invalid, and future posting timestamps do not appear as Today', () => {
  assert.equal(formatPostedDate(null, now), 'Posted recently');
  assert.equal(formatPostedDate(undefined, now), 'Posted recently');
  assert.equal(formatPostedDate('', now), 'Posted recently');
  assert.equal(formatPostedDate('not-a-date', now), 'Posted recently');
  assert.equal(formatPostedDate(dateHoursAgo(-1).toISOString(), now), 'Posted recently');
});

test('formats posting age from the supplied timestamp across day and week ranges', () => {
  const cases = [
    [dateHoursAgo(1), 'Today'],
    [dateHoursAgo(25), '1 day ago'],
    [dateHoursAgo(49), '2 days ago'],
    [dateHoursAgo(145), '6 days ago'],
    [dateHoursAgo(169), '1 week ago'],
    [dateHoursAgo(13 * 24), '1 week ago'],
    [dateHoursAgo(14 * 24), '2 weeks ago'],
    [dateHoursAgo(29 * 24), '4 weeks ago'],
  ];

  for (const [postedDate, age] of cases) {
    assert.equal(
      formatPostedDate(postedDate.toISOString(), now),
      expectedWithWeekday(postedDate, age),
    );
  }
});

test('a posting from the previous calendar day is not labeled Today even within 24 hours', () => {
  const justBeforeMidnight = new Date(2026, 11, 14, 23, 30);
  const justAfterMidnight = new Date(2026, 11, 15, 0, 15);

  assert.equal(
    formatPostedDate(justBeforeMidnight.toISOString(), justAfterMidnight.getTime()),
    expectedWithWeekday(justBeforeMidnight, '1 day ago'),
  );
});
