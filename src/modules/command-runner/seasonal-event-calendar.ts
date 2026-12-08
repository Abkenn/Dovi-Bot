import { gregorianEaster, orthodoxEaster } from 'date-easter';
import type { SeasonalDateRange } from './seasonal-command-theme.types';

const DAY_MS = 86400000;
const isoDate = (timestamp: number) =>
  new Date(timestamp).toISOString().slice(0, 10);

export const getEasterDates = (year: number) => ({
  catholic: gregorianEaster(year).toString(),
  orthodox: orthodoxEaster(year).toString(),
});

export const getEasterDateRange = (year: number): SeasonalDateRange => {
  const dates = getEasterDates(year);
  const catholic = Date.parse(dates.catholic);
  const orthodox = Date.parse(dates.orthodox);
  const earlier = Math.min(catholic, orthodox);
  const later = Math.max(catholic, orthodox);
  // Shorten the margins if the usual 10-before/7-after window exceeds 31 days.
  const wideGap = later - earlier + 17 * DAY_MS > 30 * DAY_MS;
  const beforeDays = wideGap ? 5 : 10;
  const afterDays = wideGap ? 5 : 7;
  const end = later + afterDays * DAY_MS;
  // Prefer 31 inclusive days, expanding when needed to cover both Easters.
  // Extra days go before Easter, leaving the holidays in the later half when close.
  const start = Math.min(earlier - beforeDays * DAY_MS, end - 30 * DAY_MS);
  return { theme: 'easter', start: isoDate(start), end: isoDate(end) };
};
