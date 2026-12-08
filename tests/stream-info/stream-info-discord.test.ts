vi.mock('../../src/config/discord-access', () => ({
  BOT_GUILDS: { STAGING_ENV: 'staging-guild', PROD_ENV: 'production-guild' },
}));

import { type EmbedBuilder, MessageFlagsBitField } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MusicMode, StreamKind } from '../../src/generated/prisma/client';

vi.mock('../../src/modules/stream-info/stream-info.service', () => ({
  getStreamInfo: vi.fn(),
}));

import { trackComponentMessage } from '../../src/modules/discord/component-lifecycle';
import {
  buildAppliedStreamAnnouncementChange,
  buildExpiredStreamReminderMessage,
  buildStreamAnnouncementChangePreview,
  buildStreamAnnouncementMessages,
  buildStreamAnnouncementReminderButton,
  buildStreamAnnouncementReminderMessage,
  buildStreamAnnouncementReviewMessage,
  buildStreamAnnouncementUndoPreview,
  buildStreamInfoEmbed,
  buildStreamReminderButton,
} from '../../src/modules/stream-info/stream-info.discord';
import type {
  StreamInfoResult,
  StreamOccurrence,
} from '../../src/modules/stream-info/stream-info.types';
import { getEmbedFieldValue } from '../utils/discord-output';

const makeOccurrence = (
  overrides: Partial<StreamOccurrence> = {},
): StreamOccurrence => ({
  dateKey: '2026-06-12',
  weekday: 'FRIDAY',
  startAt: new Date('2026-06-12T18:10:00.000Z'),
  endAt: new Date('2026-06-12T22:10:00.000Z'),
  streamKind: StreamKind.GAME,
  musicMode: null,
  title: 'Game Stream',
  customTitle: null,
  musicTheme: null,
  gameName: 'Test Game',
  isOverride: false,
  ...overrides,
});

const embedJson = (embed: EmbedBuilder) => embed.toJSON();

describe('stream info discord output', () => {
  it.each([
    [StreamKind.MUSIC, true, ['Remind Me']],
    [StreamKind.MUSIC, false, ['Remind Me']],
    [StreamKind.GAME, false, ['Remind Me']],
  ])('keeps only persistent reminder buttons on announcements for %s combined=%s', async (streamKind, isCombined, labels) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-12T18:00:00.000Z'));
    const occurrence = makeOccurrence({
      streamKind,
      isCombined,
      streamUrl: 'https://youtube.test/stream',
    });
    const { info } = buildStreamAnnouncementMessages({
      occurrence,
      streamInfo: {
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: occurrence,
      },
    });
    const components = info.components.map((row) => row.toJSON());
    expect(
      components.flatMap((row) =>
        row.components.map((button) =>
          'label' in button ? button.label : null,
        ),
      ),
    ).toEqual(labels);
    const message = {
      id: `persistent-${streamKind}-${isCombined}`,
      flags: new MessageFlagsBitField(),
      components: info.components,
      edit: vi.fn(),
      fetch: vi.fn(),
    };
    message.fetch.mockResolvedValue(message);
    trackComponentMessage(message as never);
    await vi.advanceTimersByTimeAsync(30 * 24 * 60 * 60_000);
    expect(message.edit).not.toHaveBeenCalled();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps announcement reminders while removing review controls at stream start', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-12T18:00:00.000Z'));
    const occurrence = makeOccurrence();
    const streamInfo = {
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: occurrence,
    };
    const reminder = buildStreamAnnouncementReminderButton(occurrence);
    const review = buildStreamAnnouncementReviewMessage(
      'reviewer',
      streamInfo,
      occurrence,
    );
    const messages = [reminder ? [reminder] : [], review.components ?? []].map(
      (components, index) => {
        const result = {
          id: `stream-expiry-${index}`,
          flags: new MessageFlagsBitField(),
          components,
          edit: vi.fn(),
          fetch: vi.fn(),
        };
        result.fetch.mockResolvedValue(result);
        trackComponentMessage(result as never);
        return result;
      },
    );
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(messages[0]?.edit).not.toHaveBeenCalled();
    expect(messages[1]?.edit).toHaveBeenCalledWith({ components: [] });
  });

  it('keeps the stream label plain and the YouTube title clickable', () => {
    vi.setSystemTime(new Date('2026-06-12T18:00:00.000Z'));

    const embed = buildStreamInfoEmbed({
      timezone: 'America/Sao_Paulo',
      current: makeOccurrence({
        streamUrl: 'https://youtube.test/watch?v=stream',
        videoTitle: 'Dark Souls III but the bosses are unionizing',
      }),
      previous: null,
      next: null,
    });

    const currentValue = getEmbedFieldValue(embed, 'Current stream');

    expect(embedJson(embed).title).toBe('Stream Info');
    expect(currentValue).toContain('Game Stream');
    expect(currentValue).toContain(
      '[Dark Souls III but the bosses are unionizing](https://youtube.test/watch?v=stream)',
    );
    expect(currentValue).toContain('(starts <t:1781287800:R>)');
    expect(currentValue).toContain('Game: Test Game');
    expect(getEmbedFieldValue(embed, 'Next stream')).toBe(
      'No upcoming stream found.',
    );
  });

  it('shows both combined-stream video links in the embed', () => {
    const embed = buildStreamInfoEmbed({
      timezone: 'America/Sao_Paulo',
      current: makeOccurrence({
        streamUrl: 'https://youtube.test/music',
        videoTitle: 'Music picks + ACE COMBAT Later',
        videos: [
          {
            title: 'Music picks + ACE COMBAT Later',
            url: 'https://youtube.test/music',
            actualStartAt: new Date('2026-06-12T18:10:00.000Z'),
            scheduledStartAt: new Date('2026-06-12T18:10:00.000Z'),
          },
          {
            title: 'ACE COMBAT 7',
            url: 'https://youtube.test/game',
            actualStartAt: null,
            scheduledStartAt: new Date('2026-06-12T19:10:00.000Z'),
          },
        ],
      }),
      previous: null,
      next: null,
    });

    const currentValue = getEmbedFieldValue(embed, 'Current stream');
    expect(currentValue).toContain(
      '[Music picks + ACE COMBAT Later](https://youtube.test/music)',
    );
    expect(currentValue).toContain('[ACE COMBAT 7](https://youtube.test/game)');
  });

  it('offers a reminder button while an announced stream starts within two hours', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-12T16:10:00.000Z'));

    const upcoming = makeOccurrence({
      streamUrl: 'https://youtube.test/watch?v=stream',
      videoTitle: 'Upcoming Stream',
      streamIsLive: false,
    });

    expect(buildStreamReminderButton(upcoming)?.toJSON()).toMatchObject({
      components: [
        {
          custom_id: 'stream-reminder:2026-06-12',
          label: 'Remind Me',
        },
      ],
    });
    expect(
      buildStreamReminderButton({ ...upcoming, streamIsLive: true }),
    ).toBeNull();
  });

  it('keeps a reminder button on an upload announcement outside the short reminder window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-07T18:10:00.000Z'));

    expect(
      buildStreamAnnouncementReminderButton(makeOccurrence())?.toJSON(),
    ).toMatchObject({
      components: [
        {
          custom_id: 'stream-reminder:2026-06-12',
          label: 'Remind Me',
        },
      ],
    });
  });

  it('keeps the upload announcement reminder button after the stream is live', () => {
    expect(
      buildStreamAnnouncementReminderButton(
        makeOccurrence({ streamIsLive: true }),
      )?.toJSON(),
    ).toMatchObject({
      components: [
        {
          custom_id: 'stream-reminder:2026-06-12',
          label: 'Remind Me',
        },
      ],
    });
  });

  it('separates the stream-info embed from the native YouTube preview message', () => {
    const occurrence = makeOccurrence({
      streamUrl: 'https://youtube.test/watch?v=stream',
      videoTitle: 'Upcoming Stream',
    });
    const streamInfo: StreamInfoResult = {
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: occurrence,
    };

    const messages = buildStreamAnnouncementMessages({
      occurrence,
      roleId: 'video-role',
      streamInfo,
    });

    expect(messages.link.content).toBe(
      '<@&video-role>\nhttps://youtube.test/watch?v=stream',
    );
    expect(messages.link.allowedMentions).toEqual({ roles: ['video-role'] });
    expect(messages.link).not.toHaveProperty('embeds');
    expect(messages.info.embeds).toHaveLength(1);
    expect(messages.info.components).toHaveLength(1);
    expect(messages.info).not.toHaveProperty('content');
  });

  it('includes both combined-stream URLs for native YouTube previews', () => {
    const occurrence = makeOccurrence({
      isCombined: true,
      streamKind: StreamKind.MUSIC,
      streamUrl: 'https://youtube.test/music',
      videoTitle: 'Music picks + ACE COMBAT Later',
      videos: [
        {
          title: 'Music picks + ACE COMBAT Later',
          url: 'https://youtube.test/music',
          actualStartAt: new Date('2026-06-12T18:10:00.000Z'),
          scheduledStartAt: new Date('2026-06-12T18:10:00.000Z'),
        },
        {
          title: 'ACE COMBAT 7',
          url: 'https://youtube.test/game',
          actualStartAt: null,
          scheduledStartAt: new Date('2026-06-12T19:10:00.000Z'),
        },
      ],
    });
    const messages = buildStreamAnnouncementMessages({
      occurrence,
      roleId: 'video-role',
      streamInfo: {
        timezone: 'America/Sao_Paulo',
        current: occurrence,
        previous: null,
        next: null,
      },
    });

    expect(messages.link.content).toBe(
      '<@&video-role>\nhttps://youtube.test/music\nhttps://youtube.test/game',
    );
    expect(messages.link).not.toHaveProperty('embeds');
    const infoEmbed = messages.info.embeds[0];
    expect(infoEmbed).toBeDefined();
    if (!infoEmbed) {
      throw new Error('Expected the stream announcement embed.');
    }
    expect(getEmbedFieldValue(infoEmbed, 'Current stream')).toContain(
      '[ACE COMBAT 7](https://youtube.test/game)',
    );
    expect(getEmbedFieldValue(infoEmbed, 'Current stream')).toContain(
      '**Music Stream:** [Music picks + ACE COMBAT Later](https://youtube.test/music)',
    );
    expect(getEmbedFieldValue(infoEmbed, 'Current stream')).toContain(
      '**Game Stream:** [ACE COMBAT 7](https://youtube.test/game)',
    );
  });

  it('labels a one-link combined stream as music plus game', () => {
    const value = getEmbedFieldValue(
      buildStreamInfoEmbed({
        timezone: 'America/Sao_Paulo',
        current: makeOccurrence({
          isCombined: true,
          streamKind: StreamKind.MUSIC,
          streamUrl: 'https://youtube.test/music',
          videoTitle: 'Music picks + ACE COMBAT Later',
        }),
        previous: null,
        next: null,
      }),
      'Current stream',
    );

    expect(value).toContain(
      '**Music + Game Stream:** [Music picks + ACE COMBAT Later](https://youtube.test/music)',
    );
  });

  it('supports a direct user ping for staging YouTube previews', () => {
    const occurrence = makeOccurrence({
      streamUrl: 'https://youtube.test/watch?v=stream',
    });
    const messages = buildStreamAnnouncementMessages({
      occurrence,
      streamInfo: {
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: occurrence,
      },
      userId: 'review-user',
    });

    expect(messages.link.content).toBe(
      '<@review-user>\nhttps://youtube.test/watch?v=stream',
    );
    expect(messages.link.allowedMentions).toEqual({ users: ['review-user'] });
  });

  it('builds the personal review reminder with automatic approve and decline controls', () => {
    const occurrence = makeOccurrence();
    const streamInfo: StreamInfoResult = {
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: occurrence,
    };

    const message = buildStreamAnnouncementReviewMessage(
      'user-1',
      streamInfo,
      occurrence,
    );

    expect(message.content).toContain('<@user-1>');
    const actionRow = message.components?.[0];
    if (!actionRow || !('toJSON' in actionRow)) {
      throw new Error('Expected an action row builder.');
    }
    expect(actionRow.toJSON()).toMatchObject({
      components: [
        { custom_id: 'stream-announcement-auto-approve:2026-06-12' },
        { custom_id: 'stream-announcement-auto-decline:2026-06-12' },
      ],
    });
  });

  it('builds an approved-change preview without any mentions', () => {
    const message = buildStreamAnnouncementChangePreview({
      action: 'PUSH',
      requestId: 'request-1',
      roleId: 'video-role',
      streamInfo: {
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: makeOccurrence(),
      },
      streamUrl: 'https://youtube.test/watch?v=stream',
    });

    expect(message.content).toBe(
      '<@&video-role>\nhttps://youtube.test/watch?v=stream\nPush this announcement?',
    );
    expect(message.allowedMentions).toEqual({ parse: [] });
    expect(message.components[0]?.toJSON()).toMatchObject({
      components: [
        {
          custom_id: 'stream-announcement-change-approve:request-1',
          label: 'Approve Push',
        },
        {
          custom_id: 'stream-announcement-change-decline:request-1',
          label: 'Decline',
        },
      ],
    });
  });

  it('replaces approved update controls with one undo button', () => {
    const message = buildAppliedStreamAnnouncementChange({
      action: 'UPDATE',
      requestId: 'request-1',
    });

    expect(message.components[0]?.toJSON()).toMatchObject({
      components: [
        {
          custom_id: 'stream-announcement-change-undo:request-1',
          label: 'Undo',
        },
      ],
    });
  });

  it('does not offer undo for push or delete actions', () => {
    expect(
      buildAppliedStreamAnnouncementChange({
        action: 'PUSH',
        requestId: 'request-1',
      }).components,
    ).toEqual([]);
    expect(
      buildAppliedStreamAnnouncementChange({
        action: 'DELETE',
        requestId: 'request-2',
      }).components,
    ).toEqual([]);
  });

  it('rebuilds the current announcement view after keeping an undo', () => {
    const message = buildAppliedStreamAnnouncementChange({
      action: 'UPDATE',
      requestId: 'request-1',
      streamInfo: {
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: makeOccurrence({ gameName: 'Current game' }),
      },
      streamUrl: 'https://youtube.test/watch?v=current',
    });

    expect(message.content).toContain('https://youtube.test/watch?v=current');
    expect('embeds' in message ? message.embeds : []).toHaveLength(1);
  });

  it('builds a confirmation preview before undoing an update', () => {
    const message = buildStreamAnnouncementUndoPreview({
      requestId: 'request-1',
      streamInfo: {
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: makeOccurrence({ gameName: 'Previous game' }),
      },
      streamUrl: 'https://youtube.test/watch?v=stream',
    });

    expect(message.components[0]?.toJSON()).toMatchObject({
      components: [
        {
          custom_id: 'stream-announcement-change-undo-approve:request-1',
          label: 'Approve Undo',
        },
        {
          custom_id: 'stream-announcement-change-undo-decline:request-1',
          label: 'Keep Current',
        },
      ],
    });
  });

  it('offers the same reminder button before a scheduled stream has a URL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-12T16:10:00.000Z'));

    expect(
      buildStreamReminderButton(
        makeOccurrence({
          streamUrl: undefined,
          videoTitle: undefined,
          streamIsLive: undefined,
        }),
      )?.toJSON(),
    ).toMatchObject({
      components: [
        {
          custom_id: 'stream-reminder:2026-06-12',
          label: 'Remind Me',
        },
      ],
    });
  });

  it('hides the reminder button before the two hour reminder window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-12T16:09:59.000Z'));

    expect(
      buildStreamReminderButton(
        makeOccurrence({
          streamUrl: 'https://youtube.test/watch?v=stream',
          videoTitle: 'Upcoming Stream',
          streamIsLive: false,
        }),
      ),
    ).toBeNull();
  });

  it('lets a pre-stream subscriber disable the later live reminder', () => {
    expect(
      buildStreamAnnouncementReminderMessage(
        'https://youtube.test/watch?v=stream',
        new Date('2026-06-12T18:10:00.000Z'),
        'reminder-1',
        true,
        false,
        'guild-1',
      ),
    ).toMatchObject({
      components: [
        {
          components: [
            {
              content:
                '# Stream starts <t:1781287800:R>\n**Live reminder: On**\n**All future streams: Off**',
            },
            {
              components: [
                expect.objectContaining({ label: 'Open Stream' }),
                expect.objectContaining({
                  customId: 'stream-live-alert-disable:reminder-1',
                  label: 'Disable Live Reminder',
                }),
                expect.objectContaining({
                  customId: 'stream-permanent-enable:guild-1:reminder-1',
                  label: 'Remind Me for All Future Streams',
                }),
              ],
            },
          ],
        },
      ],
    });
  });

  it('lets the subscriber re-enable the live reminder', () => {
    expect(
      buildStreamAnnouncementReminderMessage(
        'https://youtube.test/watch?v=stream',
        new Date('2026-06-12T18:10:00.000Z'),
        'reminder-1',
        false,
        true,
        'guild-1',
      ),
    ).toMatchObject({
      components: [
        {
          components: [
            {
              content:
                '# Stream starts <t:1781287800:R>\n**Live reminder: Off**\n**All future streams: On**',
            },
            {
              components: [
                expect.objectContaining({ label: 'Open Stream' }),
                expect.objectContaining({
                  customId: 'stream-live-alert-enable:reminder-1',
                  label: 'Enable Live Reminder',
                }),
                expect.objectContaining({
                  customId: 'stream-permanent-disable:guild-1:reminder-1',
                  label: 'Disable All Future Reminders',
                }),
              ],
            },
          ],
        },
      ],
    });
  });

  it('offers a permanent reminder toggle when a stream reminder has expired', () => {
    const disabled = buildExpiredStreamReminderMessage('guild-1', false);
    const enabled = buildExpiredStreamReminderMessage('guild-1', true);

    expect(disabled.content).toBe(
      'That stream is no longer available for reminders.\nCurrently you have all future reminders turned off.',
    );
    expect(enabled.content).toBe(
      'That stream is no longer available for reminders.\nCurrently you have all future reminders turned on.',
    );
    expect(disabled.components[0]?.toJSON()).toMatchObject({
      components: [
        expect.objectContaining({
          custom_id: 'stream-expired-permanent-enable:guild-1',
          label: 'Remind Me for All Future Streams',
        }),
      ],
    });
    expect(enabled.components[0]?.toJSON()).toMatchObject({
      components: [
        expect.objectContaining({
          custom_id: 'stream-expired-permanent-disable:guild-1',
          label: 'Disable All Future Reminders',
        }),
      ],
    });
  });

  it('uses a stable YouTube link label when the video title is absent', () => {
    const value = getEmbedFieldValue(
      buildStreamInfoEmbed({
        timezone: 'America/Sao_Paulo',
        current: makeOccurrence({
          streamUrl: 'https://youtube.test/watch?v=stream',
        }),
        previous: null,
        next: null,
      }),
      'Current stream',
    );

    expect(value).toContain(
      '[Watch on YouTube](https://youtube.test/watch?v=stream)',
    );
  });

  it('marks live current streams with started relative text', () => {
    vi.setSystemTime(new Date('2026-06-12T18:20:00.000Z'));

    const value = getEmbedFieldValue(
      buildStreamInfoEmbed({
        timezone: 'America/Sao_Paulo',
        current: makeOccurrence({ streamIsLive: true }),
        previous: null,
        next: null,
      }),
      'Current stream',
    );

    expect(value).toContain('started <t:1781287800:R>');
  });

  it('keeps delayed upcoming streams at a one-minute countdown', () => {
    vi.setSystemTime(new Date('2026-06-12T18:20:00.000Z'));

    const value = getEmbedFieldValue(
      buildStreamInfoEmbed({
        timezone: 'America/Sao_Paulo',
        current: makeOccurrence({ streamIsLive: false }),
        previous: null,
        next: null,
      }),
      'Current stream',
    );

    expect(value).toContain('starts <t:1781288460:R>');
  });

  it('keeps next stream labels plain and hides non-dictatorship music game names', () => {
    const embed = buildStreamInfoEmbed({
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: makeOccurrence({
        streamKind: StreamKind.MUSIC,
        musicMode: MusicMode.DEMOCRACY,
        title: 'Democracy Stream',
        gameName: 'Hidden Game',
        streamUrl: 'https://youtube.test/watch?v=next',
      }),
    });

    const value = getEmbedFieldValue(embed, 'Next stream');

    expect(value).toContain('Democracy Stream');
    expect(value).not.toContain('Game: Hidden Game');
  });

  it('shows an additional Saturday stream after the next Friday stream', () => {
    const following = makeOccurrence({
      dateKey: '2026-06-13',
      weekday: 'SATURDAY',
      startAt: new Date('2026-06-13T18:10:00.000Z'),
      endAt: new Date('2026-06-13T22:10:00.000Z'),
      title: 'Game Stream',
      gameName: 'Saturday Game',
    });
    const embed = buildStreamInfoEmbed({
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: makeOccurrence({
        streamKind: StreamKind.MUSIC,
        title: 'Democracy Stream',
      }),
      following,
    });

    expect(getEmbedFieldValue(embed, 'Following stream')).toContain(
      'Saturday Game',
    );
  });

  it('shows only one upcoming stream when a current stream is present', () => {
    const embed = buildStreamInfoEmbed({
      timezone: 'America/Sao_Paulo',
      current: makeOccurrence(),
      previous: null,
      next: makeOccurrence({ dateKey: '2026-06-13', weekday: 'SATURDAY' }),
      following: makeOccurrence({ dateKey: '2026-06-19' }),
    });

    expect(getEmbedFieldValue(embed, 'Next stream')).not.toBeNull();
    expect(getEmbedFieldValue(embed, 'Following stream')).toBeNull();
  });

  it.each([
    'Democracy',
    'Capitalism',
    'Dictatorship',
  ])('prefixes the end-of-month %s stream with Monthly', (mode) => {
    const embed = buildStreamInfoEmbed(
      {
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: makeOccurrence({ title: 'Patreon Capitalism Stream' }),
        lastFridayThisMonth: {
          startAt: new Date('2026-06-26T18:10:00.000Z'),
          title: `${mode} Stream`,
        },
      },
      true,
    );

    expect(getEmbedFieldValue(embed, 'Next stream')).toContain(
      'Patreon Capitalism Stream',
    );
    expect(embed.toJSON().fields?.at(-1)?.name).toBe(`Monthly ${mode} Stream`);
  });

  it('shows combined music-first streams with the later game', () => {
    const value = getEmbedFieldValue(
      buildStreamInfoEmbed({
        timezone: 'America/Sao_Paulo',
        current: makeOccurrence({
          streamKind: StreamKind.MUSIC,
          musicMode: MusicMode.PATREON_CAPITALISM,
          title: 'Patreon Capitalism Stream',
          musicTheme: 'Patreon Masters Tier',
          gameName: 'Onimusha: Way of the Sword',
          isCombined: true,
        }),
        previous: null,
        next: null,
      }),
      'Current stream',
    );

    expect(value).toContain(
      'Combined Stream: Patreon Capitalism Stream + Game Stream',
    );
    expect(value).toContain('Game later: Onimusha: Way of the Sword');
  });

  it('shows a custom title as secondary context without hiding music mode', () => {
    const value = getEmbedFieldValue(
      buildStreamInfoEmbed({
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: makeOccurrence({
          streamKind: StreamKind.MUSIC,
          musicMode: MusicMode.DEMOCRACY,
          title: 'Democracy Stream',
          customTitle: 'PACIFISM',
          musicTheme: 'Peace songs',
        }),
      }),
      'Next stream',
    );

    expect(value?.split('\n')).toEqual([
      'Democracy Stream',
      'Title: PACIFISM',
      'Theme: Peace songs',
      '<t:1781287800:F> (<t:1781287800:R>)',
    ]);
  });

  it('does not show a music theme on game streams', () => {
    const value = getEmbedFieldValue(
      buildStreamInfoEmbed({
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: makeOccurrence({ musicTheme: 'Hidden theme' }),
      }),
      'Next stream',
    );

    expect(value).not.toContain('Theme:');
  });

  it('shows game names for dictatorship music streams', () => {
    const value = getEmbedFieldValue(
      buildStreamInfoEmbed({
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: makeOccurrence({
          streamKind: StreamKind.MUSIC,
          musicMode: MusicMode.DICTATORSHIP,
          title: 'Dictatorship Stream',
          gameName: 'Shown Game',
        }),
      }),
      'Next stream',
    );

    expect(value).toContain('Game: Shown Game');
  });

  it('renders fallback next stream text when no stream exists', () => {
    const data: StreamInfoResult = {
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: null,
    };

    expect(getEmbedFieldValue(buildStreamInfoEmbed(data), 'Next stream')).toBe(
      'No upcoming stream found.',
    );
  });
});
