import type {
  SeasonalScheduleEntry,
  SeasonalTheme,
} from '../modules/command-runner/seasonal-command-theme.types';
import { getEasterDateRange } from '../modules/command-runner/seasonal-event-calendar';

export const SEASONAL_THEMES: Record<string, SeasonalTheme | null> = {
  halloween: {
    id: 'halloween',
    accentColor: 0x8b0000,
    emoji: '<a:eye:1558676165785419866>',
    embed: { every: 2, first: true, repeats: 'normal-and-reset' },
    text: { every: 5, first: false, repeats: 'skip' },
    avatar: {
      // Choose the servers that use this event avatar.
      environments: ['STAGING_ENV', 'PROD_ENV'],
      image: new URL(
        '../../assets/seasonal/halloween-avatar.png',
        import.meta.url,
      ),
      outsideWindowImage: new URL(
        '../../assets/seasonal/halloween-glitch-avatar.gif',
        import.meta.url,
      ),
      // Use { mode: 'continuous' } to keep the asset throughout the event.
      schedule: {
        mode: 'random-window',
        intervalMs: 60 * 60_000,
        durationMs: 15 * 60_000,
      },
    },
    effects: {
      emojiLifetimeMs: 15 * 60000,
      titlePulse: {
        visibleMs: 8000,
        minIntervalMs: 30000,
        maxIntervalMs: 90000,
        lifetimeMs: 30 * 60000,
      },
      activityButton: {
        delayMs: 15000,
        durationMs: 30 * 60000,
        cycleMs: 30000,
      },
    },
  },
  christmas: {
    id: 'christmas',
    accentColor: 0xc41e3a,
    emoji: '🎁',
    embed: { every: 3, first: false, repeats: 'skip' },
    text: { every: 8, first: false, repeats: 'skip' },
    avatar: {
      environments: ['STAGING_ENV', 'PROD_ENV'],
      image: new URL(
        '../../assets/seasonal/christmas-avatar.png',
        import.meta.url,
      ),
      schedule: { mode: 'continuous' },
    },
    effects: {
      emojiLifetimeMs: 15 * 60000,
      titlePulse: {
        visibleMs: 12000,
        minIntervalMs: 3 * 60000,
        maxIntervalMs: 6 * 60000,
        lifetimeMs: 30 * 60000,
      },
      activityButton: {
        delayMs: 60000,
        durationMs: 30 * 60000,
        cycleMs: 3 * 60000,
        visibleMs: 12000,
        maxButtons: 1,
      },
    },
  },
  easter: null,
};

// Inclusive dates in America/Sao_Paulo. First matching event wins.
export const SEASONAL_DATE_RANGES: readonly SeasonalScheduleEntry[] = [
  { theme: 'halloween', start: '10-01', end: '10-31' },
  { theme: 'christmas', start: '12-01', end: '01-03' },
  { theme: 'easter', dates: getEasterDateRange },
];

export const getSeasonalTheme = (
  mode = 'auto',
  now = new Date(),
): SeasonalTheme | null => {
  if (mode === 'normal') return null;
  if (mode !== 'auto')
    return Object.hasOwn(SEASONAL_THEMES, mode)
      ? (SEASONAL_THEMES[mode] ?? null)
      : null;
  const date = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(now);
  const year = Number(date.slice(0, 4));
  const theme = SEASONAL_DATE_RANGES.find((entry) => {
    const { start, end } = 'dates' in entry ? entry.dates(year) : entry;
    const current = start.length === 5 ? date.slice(5) : date;
    return start <= end
      ? current >= start && current <= end
      : current >= start || current <= end;
  })?.theme;
  return theme ? (SEASONAL_THEMES[theme] ?? null) : null;
};
