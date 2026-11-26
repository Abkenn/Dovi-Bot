import { DateTime } from 'luxon';
import {
  MusicMode,
  ScheduleStatus,
  StreamKind,
  type StreamScheduleOverride,
} from '../../generated/prisma/client';
import type { StreamOccurrence } from './stream-info.types';
import { resolveTitle } from './stream-info.utils';

export const FRIDAY_ROTATION_START_DATE_KEY = '2026-08-28';

const KNOWN_CONSUMED_DATE_KEYS = new Set(['2026-08-28']);

type FridayRotationEntry = {
  musicMode: MusicMode;
  musicTheme: string | null;
};

const MONTHLY_ROTATION = [
  { musicMode: MusicMode.CAPITALISM, musicTheme: null },
  { musicMode: MusicMode.DEMOCRACY, musicTheme: null },
] as const satisfies readonly FridayRotationEntry[];

const isLastFridayOfMonth = (date: DateTime): boolean =>
  date.plus({ days: 7 }).month !== date.month;

const getPatreonEntry = (
  date: DateTime,
  delayedMonthlySlots: number,
): FridayRotationEntry => ({
  musicMode: MusicMode.PATREON_CAPITALISM,
  musicTheme:
    date.day <= 7 + delayedMonthlySlots * 7
      ? 'Patreon Gods & Oracles Tier'
      : 'Patreon Masters Tier',
});

const consumesRotationEntry = (
  override: StreamScheduleOverride | undefined,
  expected: FridayRotationEntry,
) => {
  if (!override) return true;
  if (override.status === ScheduleStatus.CANCELLED) return false;

  const streamKind = override.streamKind ?? StreamKind.MUSIC;
  const musicMode = override.musicMode ?? expected.musicMode;

  return streamKind === StreamKind.MUSIC && musicMode === expected.musicMode;
};

const getRotationEntry = (
  streamDateKey: string,
  overrides: ReadonlyMap<string, StreamScheduleOverride>,
): FridayRotationEntry | null => {
  const start = DateTime.fromISO(FRIDAY_ROTATION_START_DATE_KEY, {
    zone: 'America/Sao_Paulo',
  });
  const target = DateTime.fromISO(streamDateKey, {
    zone: 'America/Sao_Paulo',
  });
  if (target.toMillis() < start.toMillis()) return null;
  let monthlyIndex = 0;
  let pendingMonthlyStreams = 0;
  let delayedMonthlySlots = 0;
  let date = start;

  while (date.toMillis() <= target.toMillis()) {
    const dateKey = date.toFormat('yyyy-LL-dd');
    if (date.day <= 7) delayedMonthlySlots = 0;
    if (isLastFridayOfMonth(date)) pendingMonthlyStreams += 1;

    const monthly = MONTHLY_ROTATION[monthlyIndex % MONTHLY_ROTATION.length];
    if (!monthly) throw new Error('Friday stream rotation is empty.');
    const expected =
      pendingMonthlyStreams > 0
        ? monthly
        : getPatreonEntry(date, delayedMonthlySlots);
    if (dateKey === streamDateKey) return expected;

    // A monthly special keeps its place through skips and substitutions.
    // Each delayed Friday displaces one Patreon slot in the receiving month.
    if (pendingMonthlyStreams > 0) {
      if (!isLastFridayOfMonth(date)) delayedMonthlySlots += 1;
      if (
        KNOWN_CONSUMED_DATE_KEYS.has(dateKey) ||
        consumesRotationEntry(overrides.get(dateKey), expected)
      ) {
        monthlyIndex += 1;
        pendingMonthlyStreams -= 1;
      }
    }
    date = date.plus({ days: 7 });
  }

  return null;
};

export const applyFridayMusicRotation = (
  occurrence: StreamOccurrence,
  overrides: ReadonlyMap<string, StreamScheduleOverride>,
): StreamOccurrence => {
  if (occurrence.weekday !== 'FRIDAY') return occurrence;

  const entry = getRotationEntry(occurrence.dateKey, overrides);
  if (!entry) return occurrence;

  return {
    ...occurrence,
    streamKind: StreamKind.MUSIC,
    musicMode: entry.musicMode,
    title: resolveTitle(StreamKind.MUSIC, entry.musicMode, null),
    musicTheme: entry.musicTheme,
    gameName: null,
  };
};
