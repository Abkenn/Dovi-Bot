import { afterEach, describe, expect, it, vi } from 'vitest';
import { StreamKind } from '../../src/generated/prisma/client';
import {
  applyStreamAnnouncementEdits,
  findEditableStreamAnnouncementOccurrence,
  isStreamAnnouncementEligible,
  isStreamAnnouncementHeadsUpDue,
  isStreamAnnouncementReviewDue,
} from '../../src/modules/stream-info/stream-announcement.utils';
import type {
  StreamInfoResult,
  StreamOccurrence,
} from '../../src/modules/stream-info/stream-info.types';

const occurrence: StreamOccurrence = {
  dateKey: '2026-09-11',
  weekday: 'FRIDAY',
  startAt: new Date('2026-09-11T18:10:00.000Z'),
  endAt: new Date('2026-09-11T22:10:00.000Z'),
  streamKind: StreamKind.GAME,
  musicMode: null,
  title: 'Game Stream',
  customTitle: null,
  musicTheme: null,
  gameName: 'Unknown',
  isOverride: false,
};

const streamInfo: StreamInfoResult = {
  timezone: 'America/Sao_Paulo',
  current: null,
  previous: occurrence,
  next: occurrence,
};

describe('stream announcement timing', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ['2026-09-11T17:49:59.999Z', '2026-09-09T12:00:00Z', false],
    ['2026-09-11T17:50:00Z', '2026-09-11T05:50:00Z', true],
    ['2026-09-11T17:50:00Z', '2026-09-11T05:50:00.001Z', false],
    ['2026-09-11T17:59:00Z', '2026-09-09T12:00:00Z', true],
    ['2026-09-11T17:59:00Z', '2026-09-11T17:40:00Z', false],
    ['2026-09-11T18:10:00Z', '2026-09-09T12:00:00Z', false],
    ['2026-09-11T18:11:00Z', '2026-09-09T12:00:00Z', false],
  ])('checks the heads-up window at %s for an announcement from %s', (now, announcedAt, expected) => {
    expect(
      isStreamAnnouncementHeadsUpDue({
        occurrence,
        announcedAt: new Date(announcedAt),
        now: new Date(now),
      }),
    ).toBe(expected);
  });

  it('does not send a pre-stream heads-up once YouTube is already live', () => {
    expect(
      isStreamAnnouncementHeadsUpDue({
        occurrence: { ...occurrence, streamIsLive: true },
        announcedAt: new Date('2026-09-09T12:00:00Z'),
        now: new Date('2026-09-11T17:50:00Z'),
      }),
    ).toBe(false);
  });

  it('announces a public upcoming stream immediately even hours before start', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-11T12:00:00Z'));
    expect(
      isStreamAnnouncementEligible({
        ...occurrence,
        streamUrl: 'https://www.youtube.com/watch?v=new',
        streamIsLive: false,
      }),
    ).toBe(true);
    expect(isStreamAnnouncementEligible(occurrence)).toBe(false);
    expect(isStreamAnnouncementEligible(null)).toBe(false);
    vi.setSystemTime(new Date('2026-09-12T12:00:00Z'));
    expect(
      isStreamAnnouncementEligible({
        ...occurrence,
        streamUrl: 'https://www.youtube.com/watch?v=old',
        streamIsLive: false,
      }),
    ).toBe(false);
  });
  it('allows a late automatic announcement when a stream is already live', () => {
    expect(
      isStreamAnnouncementEligible({ ...occurrence, streamIsLive: true }),
    ).toBe(true);
  });

  it('starts the personal review window fifty minutes before any scheduled occurrence', () => {
    expect(
      isStreamAnnouncementReviewDue(
        occurrence,
        new Date('2026-09-11T17:19:59.999Z'),
      ),
    ).toBe(false);
    expect(
      isStreamAnnouncementReviewDue(
        occurrence,
        new Date('2026-09-11T17:20:00.000Z'),
      ),
    ).toBe(true);
  });

  it('allows implicit updates from one hour before through eight hours after start', () => {
    expect(
      findEditableStreamAnnouncementOccurrence(
        streamInfo,
        new Date('2026-09-11T17:10:00.000Z'),
      ),
    ).toEqual(occurrence);
    expect(
      findEditableStreamAnnouncementOccurrence(
        streamInfo,
        new Date('2026-09-12T02:10:00.000Z'),
      ),
    ).toEqual(occurrence);
  });

  it('rejects implicit updates outside the update window', () => {
    expect(
      findEditableStreamAnnouncementOccurrence(
        streamInfo,
        new Date('2026-09-11T17:09:59.999Z'),
      ),
    ).toBeNull();
    expect(
      findEditableStreamAnnouncementOccurrence(
        streamInfo,
        new Date('2026-09-12T02:10:00.001Z'),
      ),
    ).toBeNull();
  });

  it('applies music announcement edits without changing other occurrences', () => {
    const updated = applyStreamAnnouncementEdits(
      streamInfo,
      occurrence.dateKey,
      {
        streamKind: 'MUSIC',
        musicMode: 'DICTATORSHIP',
        musicTheme: 'Boss themes',
        gameName: 'Onimusha',
        title: 'Launch night',
        streamUrl: 'https://youtube.test/watch?v=stream',
      },
    );

    expect(updated.next).toMatchObject({
      streamKind: 'MUSIC',
      musicMode: 'DICTATORSHIP',
      musicTheme: 'Boss themes',
      gameName: 'Onimusha',
      customTitle: 'Launch night',
      streamUrl: 'https://youtube.test/watch?v=stream',
    });
  });

  it('clears music-only fields when changing an announcement to a game stream', () => {
    const updated = applyStreamAnnouncementEdits(
      {
        ...streamInfo,
        next: {
          ...occurrence,
          streamKind: 'MUSIC',
          musicMode: 'DEMOCRACY',
          musicTheme: 'Theme',
        },
      },
      occurrence.dateKey,
      { streamKind: 'GAME' },
    );

    expect(updated.next).toMatchObject({
      streamKind: 'GAME',
      musicMode: null,
      musicTheme: null,
    });
  });

  it('rejects edits when a stored date is absent from the snapshot', () => {
    expect(() =>
      applyStreamAnnouncementEdits(streamInfo, 'missing-date', {
        gameName: 'Onimusha',
      }),
    ).toThrow('no longer has its stream data');
  });
});
