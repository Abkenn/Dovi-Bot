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
        },
        suppressedScheduledDateKey: null,
      }),
    );
  });
  afterEach(() => vi.useRealTimers());

  it('never lists November 27 after a YouTube current stream on December 4', async () => {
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
