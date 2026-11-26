import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicMode, ScheduleStatus } from '../../src/generated/prisma/client';
import type { StreamOccurrence } from '../../src/modules/stream-info/stream-info.types';

const dependencies = vi.hoisted(() => ({
  ensureGuildStreamConfig: vi.fn(),
  findEnabledStreamScheduleDefaults: vi.fn(),
  findStreamScheduleOverridesInDateRange: vi.fn(),
  getYouTubeStreamResolution: vi.fn(),
}));
vi.mock('@data/queries/stream-info', () => dependencies);
vi.mock('@data/transactions/stream-info', () => ({}));
vi.mock(
  '../../src/modules/stream-info/stream-info.youtube',
  () => dependencies,
);

import {
  getStreamInfo,
  getStreamInfoForAnnouncementPreview,
} from '../../src/modules/stream-info/stream-info.service';
import {
  DEFAULT_GUILD_STREAM_CONFIG,
  DEFAULT_STREAM_SCHEDULE,
  startTimeToMinutes,
} from '../../src/modules/stream-info/stream-schedule.config';

describe('delayed stream schedule resolution', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-26T18:00:00Z'));
    dependencies.ensureGuildStreamConfig.mockResolvedValue({
      ...DEFAULT_GUILD_STREAM_CONFIG,
      defaultGameName: 'Ace Combat 8',
    });
    dependencies.findEnabledStreamScheduleDefaults.mockResolvedValue(
      DEFAULT_STREAM_SCHEDULE.map((rule) => ({
        ...rule,
        startMinutes: startTimeToMinutes(rule.startTime),
      })),
    );
    dependencies.findStreamScheduleOverridesInDateRange.mockResolvedValue([]);
    dependencies.getYouTubeStreamResolution.mockImplementation(
      async ({ occurrences }: { occurrences: StreamOccurrence[] }) => ({
        current: {
          ...occurrences.find((row) => row.dateKey === '2026-12-04'),
          streamUrl: 'https://youtube.test/delayed',
          streamIsLive: false,
        },
        suppressedScheduledDateKey: null,
      }),
    );
  });
  afterEach(() => vi.useRealTimers());

  it('keeps this Friday ahead of an upcoming video for next Friday', async () => {
    const info = await getStreamInfo('guild');
    expect(info.current).toBeNull();
    expect(info.next?.dateKey).toBe('2026-11-27');
    expect(info.following?.dateKey).toBe('2026-11-28');
  });

  it('keeps a Saturday video on Following until Friday is over', async () => {
    dependencies.getYouTubeStreamResolution.mockImplementation(
      async ({ occurrences }: { occurrences: StreamOccurrence[] }) => ({
        current: {
          ...occurrences.find((row) => row.dateKey === '2026-11-28'),
          streamUrl: 'https://youtube.test/saturday',
          streamIsLive: false,
        },
        suppressedScheduledDateKey: null,
      }),
    );
    const info = await getStreamInfo('guild');
    expect(info.current).toBeNull();
    expect(info.next?.dateKey).toBe('2026-11-27');
    expect(info.following).toMatchObject({
      dateKey: '2026-11-28',
      streamUrl: 'https://youtube.test/saturday',
    });
    vi.setSystemTime(new Date('2026-11-27T19:00:00Z'));
    const duringFriday = await getStreamInfo('guild');
    expect(duringFriday.current?.dateKey).toBe('2026-11-27');
    expect(duringFriday.next).toMatchObject({
      dateKey: '2026-11-28',
      streamUrl: 'https://youtube.test/saturday',
    });
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));
    const afterFriday = await getStreamInfo('guild');
    expect(afterFriday.current).toBeNull();
    expect(afterFriday.next?.dateKey).toBe('2026-11-28');
    vi.setSystemTime(new Date('2026-11-28T18:10:00Z'));
    const atStart = await getStreamInfo('guild');
    expect(atStart.current?.dateKey).toBe('2026-11-28');
  });

  it('keeps the delayed Friday upcoming even when both earlier streams are skipped', async () => {
    dependencies.findStreamScheduleOverridesInDateRange.mockResolvedValue(
      ['2026-11-27', '2026-11-28'].map((streamDateKey) => ({
        streamDateKey,
        status: ScheduleStatus.CANCELLED,
      })),
    );
    const info = await getStreamInfo('guild');
    expect(info.current).toBeNull();
    expect(info.next).toMatchObject({
      dateKey: '2026-12-04',
      musicMode: MusicMode.DEMOCRACY,
      streamUrl: 'https://youtube.test/delayed',
    });
    expect(info.following?.dateKey).toBe('2026-12-05');
  });

  it('lets an actually live YouTube stream take priority', async () => {
    dependencies.getYouTubeStreamResolution.mockImplementation(
      async ({ occurrences }: { occurrences: StreamOccurrence[] }) => ({
        current: {
          ...occurrences.find((row) => row.dateKey === '2026-12-04'),
          streamIsLive: true,
        },
        suppressedScheduledDateKey: null,
      }),
    );
    const info = await getStreamInfo('guild');
    expect(info.current?.dateKey).toBe('2026-12-04');
    expect(info.next?.dateKey).toBe('2026-12-05');
  });

  it('uses the saved Friday/Saturday skips for delayed announcement previews', async () => {
    dependencies.findStreamScheduleOverridesInDateRange.mockResolvedValue(
      ['2026-11-27', '2026-11-28'].map((streamDateKey) => ({
        streamDateKey,
        status: ScheduleStatus.CANCELLED,
      })),
    );
    const info = await getStreamInfoForAnnouncementPreview(
      'guild',
      '2026-12-04',
    );
    expect(info.current).toMatchObject({
      dateKey: '2026-12-04',
      musicMode: MusicMode.DEMOCRACY,
      musicTheme: null,
    });
    expect(info.next?.dateKey).toBe('2026-12-05');
    const request =
      dependencies.findStreamScheduleOverridesInDateRange.mock.calls.at(
        -1,
      )?.[0];
    expect(request.start).toBe('2026-08-28');
  });
});
