const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export const formatLivePostedAge = (dateValue, nowTimestamp = Date.now()) => {
  if (dateValue === null || dateValue === undefined || dateValue === '') {
    return 'Posted recently';
  }

  const postedDate = new Date(dateValue);
  if (Number.isNaN(postedDate.getTime())) return 'Posted recently';

  const elapsedMilliseconds = nowTimestamp - postedDate.getTime();
  if (elapsedMilliseconds < 0) return 'Posted recently';

  const now = new Date(nowTimestamp);
  const postedDay = Date.UTC(
    postedDate.getFullYear(),
    postedDate.getMonth(),
    postedDate.getDate(),
  );
  const currentDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = Math.floor((currentDay - postedDay) / MILLISECONDS_PER_DAY);
  if (daysAgo <= 0) return 'Today';
  if (daysAgo === 1) return '1 day ago';
  if (daysAgo < 7) return `${daysAgo} days ago`;
  if (daysAgo < 14) return '1 week ago';
  return `${Math.floor(daysAgo / 7)} weeks ago`;
};

export const formatPostedDate = (dateValue, nowTimestamp = Date.now()) => {
  if (dateValue === null || dateValue === undefined || dateValue === '') {
    return 'Posted recently';
  }

  const postedDate = new Date(dateValue);
  if (Number.isNaN(postedDate.getTime())) return 'Posted recently';

  const elapsedMilliseconds = nowTimestamp - postedDate.getTime();
  if (elapsedMilliseconds < 0) return 'Posted recently';

  const now = new Date(nowTimestamp);
  const isSameCalendarDay = postedDate.getFullYear() === now.getFullYear()
    && postedDate.getMonth() === now.getMonth()
    && postedDate.getDate() === now.getDate();
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(postedDate);

  if (isSameCalendarDay && elapsedMilliseconds < MILLISECONDS_PER_DAY) {
    return `${weekday} • Today`;
  }

  const daysAgo = Math.max(
    isSameCalendarDay ? 0 : 1,
    Math.floor(elapsedMilliseconds / MILLISECONDS_PER_DAY),
  );
  if (daysAgo === 1) return `${weekday} • 1 day ago`;
  if (daysAgo < 7) return `${weekday} • ${daysAgo} days ago`;
  if (daysAgo < 14) return `${weekday} • 1 week ago`;

  const weeksAgo = Math.floor(daysAgo / 7);
  return `${weekday} • ${weeksAgo} weeks ago`;
};
