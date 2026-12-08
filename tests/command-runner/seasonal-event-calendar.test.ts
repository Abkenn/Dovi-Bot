import { describe, expect, it } from 'vitest';
import {
  getSeasonalTheme,
  SEASONAL_THEMES,
} from '../../src/config/seasonal-themes';
import {
  getEasterDateRange,
  getEasterDates,
} from '../../src/modules/command-runner/seasonal-event-calendar';

const DAY_MS = 86400000;

describe('Easter event calendar', () => {
  // Published Western/Orthodox dates, including coincident and five-week gaps.
  it.each([
    [2025, '2025-04-20', '2025-04-20'],
    [2026, '2026-04-05', '2026-04-12'],
    [2027, '2027-03-28', '2027-05-02'],
    [2028, '2028-04-16', '2028-04-16'],
    [2029, '2029-04-01', '2029-04-08'],
    [2030, '2030-04-21', '2030-04-28'],
  ])('calculates both Easter dates in %i', (year, catholic, orthodox) => {
    expect(getEasterDates(year as number)).toEqual({ catholic, orthodox });
  });

  it.each([
    [2026, '2026-03-20', '2026-04-19'],
    [2027, '2027-03-23', '2027-05-07'],
    [2028, '2028-03-24', '2028-04-23'],
  ])('covers both holidays with inclusive margins in %i', (year, start, end) => {
    expect(getEasterDateRange(year as number)).toEqual({
      theme: 'easter',
      start,
      end,
    });
  });

  it('preserves both margins across years and places close Easters in the later half', () => {
    for (let year = 1900; year <= 2200; year++) {
      const dates = Object.values(getEasterDates(year))
        .map(Date.parse)
        .sort((a, b) => a - b);
      const earlier = dates[0] as number;
      const later = dates[1] as number;
      expect(new Date(earlier).getUTCDay()).toBe(0);
      expect(new Date(later).getUTCDay()).toBe(0);
      const range = getEasterDateRange(year);
      const start = Date.parse(range.start);
      const end = Date.parse(range.end);
      const wideGap = later - earlier > 13 * DAY_MS;
      expect((earlier - start) / DAY_MS).toBeGreaterThanOrEqual(
        wideGap ? 5 : 10,
      );
      expect((end - later) / DAY_MS).toBe(wideGap ? 5 : 7);
      expect((end - start) / DAY_MS + 1).toBeGreaterThanOrEqual(31);
      if (later - earlier > 20 * DAY_MS) {
        expect((earlier - start) / DAY_MS).toBe(5);
      }
      if (later - earlier <= 7 * DAY_MS) {
        expect((end - start) / DAY_MS + 1).toBe(31);
        expect(earlier - start).toBeGreaterThan((end - start) / 2);
      }
    }
  });

  it('selects the computed event using inclusive São Paulo dates once a theme is configured', () => {
    const previous = SEASONAL_THEMES.easter;
    const christmas = SEASONAL_THEMES.christmas;
    if (!christmas) throw new Error('Missing theme fixture');
    SEASONAL_THEMES.easter = { ...christmas, id: 'easter' };
    try {
      expect(
        getSeasonalTheme('auto', new Date('2027-03-23T02:59:59Z')),
      ).toBeNull();
      expect(
        getSeasonalTheme('auto', new Date('2027-03-23T03:00:00Z'))?.id,
      ).toBe('easter');
      expect(
        getSeasonalTheme('auto', new Date('2027-05-08T02:59:59Z'))?.id,
      ).toBe('easter');
      expect(
        getSeasonalTheme('auto', new Date('2027-05-08T03:00:00Z')),
      ).toBeNull();
      expect(
        getSeasonalTheme('normal', new Date('2027-04-01T12:00:00Z')),
      ).toBeNull();
    } finally {
      SEASONAL_THEMES.easter = previous ?? null;
    }
  });
});
