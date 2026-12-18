import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type Client,
  ContainerBuilder,
  EmbedBuilder,
  type Message,
} from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSeasonalTheme } from '../../src/config/seasonal-themes';
import { getBotSeasonalTheme } from '../../src/modules/command-runner/seasonal-theme.service';

vi.mock('../../src/modules/command-runner/seasonal-theme.service', () => ({
  getBotSeasonalTheme: vi.fn().mockResolvedValue(null),
}));

const streamInfoMessageQueries = vi.hoisted(() => ({
  deleteExpiredStreamInfoMessages: vi.fn(),
  deleteLastStreamInfoMessage: vi.fn(),
  findLatestStreamInfoCommandTargets: vi.fn(),
  findLastStreamInfoMessages: vi.fn(),
  findLastStreamInfoMessagesForGuild: vi.fn(),
  findStreamInfoMessageForChannel: vi.fn(),
  upsertLastStreamInfoMessage: vi.fn(),
}));

const streamAnnouncementQueries = vi.hoisted(() => ({
  createStreamAnnouncement: vi.fn(),
  findStreamAnnouncementByDate: vi.fn(),
  findStreamAnnouncementPlan: vi.fn(),
  markStreamAnnouncementReviewSent: vi.fn(),
}));

const streamAnnouncementChangeService = vi.hoisted(() => ({
  editTrackedAnnouncement: vi.fn(),
}));

const streamInfoDiscord = vi.hoisted(() => ({
  buildStreamAnnouncementMessages: vi.fn(),
  buildStreamAnnouncementReviewMessage: vi.fn(),
  buildStreamInfoEmbed: vi.fn(),
  buildStreamReminderButton: vi.fn(),
}));

const embeddedAppDiscord = vi.hoisted(() => ({
  buildEmbeddedAppStatsButton: vi.fn(),
}));

const streamInfoService = vi.hoisted(() => ({
  getStreamInfo: vi.fn(),
  getStreamInfoForAnnouncementPreview: vi.fn(),
}));

const streamReminderService = vi.hoisted(() => ({
  deliverStreamReminders: vi.fn(),
}));

const streamReminderUtils = vi.hoisted(() => ({
  getStreamReminderOccurrence: vi.fn(),
}));

const streamCombinedService = vi.hoisted(() => ({
  automaticallyCombinePlannedStream: vi.fn(),
}));

vi.mock('@data/queries/stream-info-message', () => ({
  deleteExpiredStreamInfoMessages:
    streamInfoMessageQueries.deleteExpiredStreamInfoMessages,
  deleteLastStreamInfoMessage:
    streamInfoMessageQueries.deleteLastStreamInfoMessage,
  findLatestStreamInfoCommandTargets:
    streamInfoMessageQueries.findLatestStreamInfoCommandTargets,
  findLastStreamInfoMessages:
    streamInfoMessageQueries.findLastStreamInfoMessages,
  findLastStreamInfoMessagesForGuild:
    streamInfoMessageQueries.findLastStreamInfoMessagesForGuild,
  findStreamInfoMessageForChannel:
    streamInfoMessageQueries.findStreamInfoMessageForChannel,
  upsertLastStreamInfoMessage:
    streamInfoMessageQueries.upsertLastStreamInfoMessage,
}));
vi.mock('@data/queries/stream-announcement', () => streamAnnouncementQueries);
vi.mock(
  '../../src/modules/stream-info/stream-announcement-change.service',
  () => streamAnnouncementChangeService,
);

vi.mock('../../src/config/discord-access', () => ({
  BOT_GUILDS: {
    STAGING_ENV: 'staging-guild',
    PROD_ENV: 'production-guild',
  },
}));

vi.mock('../../src/modules/stream-info/stream-info.discord', () => ({
  STREAM_STAGING_REMINDER_CUSTOM_ID_PREFIX: 'stream-staging-reminder',
  buildStreamAnnouncementMessages:
    streamInfoDiscord.buildStreamAnnouncementMessages,
  buildStreamAnnouncementReviewMessage:
    streamInfoDiscord.buildStreamAnnouncementReviewMessage,
  buildStreamInfoEmbed: streamInfoDiscord.buildStreamInfoEmbed,
  buildStreamReminderButton: streamInfoDiscord.buildStreamReminderButton,
}));

vi.mock('../../src/modules/embedded-app/embedded-app-stats.discord', () => ({
  buildEmbeddedAppStatsButton: embeddedAppDiscord.buildEmbeddedAppStatsButton,
}));

vi.mock('../../src/modules/stream-info/stream-info.service', () => ({
  getStreamInfo: streamInfoService.getStreamInfo,
  getStreamInfoForAnnouncementPreview:
    streamInfoService.getStreamInfoForAnnouncementPreview,
}));

vi.mock('../../src/modules/stream-info/stream-reminder.service', () => ({
  deliverStreamReminders: streamReminderService.deliverStreamReminders,
}));
vi.mock(
  '../../src/modules/stream-info/stream-reminder.utils',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../src/modules/stream-info/stream-reminder.utils')
    >()),
    getStreamReminderOccurrence:
      streamReminderUtils.getStreamReminderOccurrence,
  }),
);
vi.mock('../../src/modules/stream-info/stream-combined.service', () => ({
  automaticallyCombinePlannedStream:
    streamCombinedService.automaticallyCombinePlannedStream,
}));

import {
  adoptLastStreamInfoMessage,
  announcePlannedStreamInfo,
  postStagingStreamAnnouncement,
  refreshGuildStreamInfoMessages,
  refreshLastStreamInfoMessages,
  refreshStreamInfoMessage,
  registerLastStreamInfoMessage,
  sendStreamAnnouncementReviewReminder,
} from '../../src/modules/stream-info/stream-info-message-updater.service';

const makeClient = ({
  channel,
  botUserId = 'bot-1',
}: {
  channel: unknown;
  botUserId?: string | null;
}): Client =>
  ({
    user: botUserId ? { id: botUserId } : null,
    channels: {
      fetch: vi.fn().mockResolvedValue(channel),
    },
  }) as unknown as Client;

const makeMessage = (isThread = false) => {
  const edit = vi.fn().mockResolvedValue(undefined);

  return {
    id: 'message-1',
    components: [],
    createdTimestamp: Date.now(),
    edit,
    channel: {
      isThread: () => isThread,
    },
  } as unknown as Message & { edit: typeof edit };
};

describe('stream info message updater', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      next: null,
    });
    streamInfoService.getStreamInfoForAnnouncementPreview.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: null,
    });
    streamInfoDiscord.buildStreamReminderButton.mockReturnValue(null);
    streamInfoDiscord.buildStreamAnnouncementMessages.mockReturnValue({
      info: { content: 'stream info' },
      link: { content: 'youtube link' },
    });
    streamInfoDiscord.buildStreamAnnouncementReviewMessage.mockReturnValue({
      content: 'review',
    });
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue(
      null,
    );
    streamAnnouncementChangeService.editTrackedAnnouncement.mockResolvedValue(
      undefined,
    );
    streamAnnouncementQueries.findStreamAnnouncementPlan.mockResolvedValue(
      null,
    );
    embeddedAppDiscord.buildEmbeddedAppStatsButton.mockReturnValue(null);
    streamReminderService.deliverStreamReminders.mockResolvedValue(undefined);
    streamReminderUtils.getStreamReminderOccurrence.mockReturnValue(null);
    streamCombinedService.automaticallyCombinePlannedStream.mockImplementation(
      async (_guildId, occurrence) => occurrence,
    );
    streamInfoMessageQueries.deleteExpiredStreamInfoMessages.mockResolvedValue(
      undefined,
    );
    streamInfoMessageQueries.findLastStreamInfoMessages.mockResolvedValue([]);
    streamInfoMessageQueries.findLastStreamInfoMessagesForGuild.mockResolvedValue(
      [],
    );
    streamInfoMessageQueries.findStreamInfoMessageForChannel.mockResolvedValue(
      null,
    );
    streamInfoMessageQueries.upsertLastStreamInfoMessage.mockResolvedValue(
      undefined,
    );
    streamInfoMessageQueries.findLatestStreamInfoCommandTargets.mockResolvedValue(
      [],
    );
  });

  it('announces planned production stream info once when a URL is available', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-01T17:40:00.000Z'));
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: 'announcement-link-1' })
      .mockResolvedValueOnce({ id: 'announcement-info-1' });
    const existingMessage = makeMessage();
    const client = makeClient({
      channel: {
        send,
        messages: { fetch: vi.fn().mockResolvedValue(existingMessage) },
      },
    });
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      next: {
        dateKey: '2026-08-01',
        startAt: new Date('2026-08-01T18:10:00.000Z'),
        streamUrl: 'https://youtube.test/watch?v=planned',
      },
    });
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(new EmbedBuilder());

    await announcePlannedStreamInfo(client);

    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenNthCalledWith(1, { content: 'youtube link' });
    expect(send).toHaveBeenNthCalledWith(2, { content: 'stream info' });
    expect(
      streamAnnouncementQueries.createStreamAnnouncement,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        guildId: 'production-guild',
        channelId: '1137241032568868865',
        messageId: 'announcement-info-1',
        linkMessageId: 'announcement-link-1',
        streamDateKey: '2026-08-01',
        streamUrl: 'https://youtube.test/watch?v=planned',
      }),
    );

    send.mockClear();
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue({
      guildId: 'production-guild',
      channelId: '1137241032568868865',
      messageId: 'announcement-1',
      linkMessageId: 'announcement-link-1',
      streamDateKey: '2026-08-01',
      streamInfoJson: JSON.stringify({
        timezone: 'America/Sao_Paulo',
        current: null,
        previous: null,
        next: {
          dateKey: '2026-08-01',
          weekday: 'SATURDAY',
          startAt: '2026-08-01T18:10:00.000Z',
          endAt: '2026-08-01T22:10:00.000Z',
          streamKind: 'GAME',
          musicMode: null,
          title: 'Game Stream',
          customTitle: null,
          musicTheme: null,
          gameName: 'Test Game',
          streamUrl: 'https://youtube.test/watch?v=planned',
          videoTitle: 'Planned stream',
          isOverride: false,
        },
      }),
      streamUrl: 'https://youtube.test/watch?v=planned',
    });

    await announcePlannedStreamInfo(client);

    expect(send).not.toHaveBeenCalled();
    expect(existingMessage.edit).not.toHaveBeenCalled();
  });

  it('reannounces an old scheduled stream once near start, including after a restart', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-01T17:50:00Z'));
    const occurrence = {
      dateKey: '2026-08-01',
      weekday: 'SATURDAY',
      startAt: new Date('2026-08-01T18:10:00Z'),
      endAt: new Date('2026-08-01T22:10:00Z'),
      streamKind: 'GAME',
      musicMode: null,
      title: 'Game Stream',
      gameName: 'Unknown',
      customTitle: null,
      musicTheme: null,
      streamUrl: 'https://youtube.test/watch?v=planned',
      streamIsLive: false,
      isOverride: false,
    };
    const streamInfo = {
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: occurrence,
    };
    streamInfoService.getStreamInfo.mockResolvedValue(streamInfo);
    const firstAnnouncement = {
      messageId: 'old-info',
      announcedAt: new Date('2026-07-30T12:00:00Z'),
      streamUrl: occurrence.streamUrl,
      streamInfoJson: JSON.stringify(streamInfo),
    };
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue(
      firstAnnouncement,
    );
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: 'heads-up-link' })
      .mockResolvedValueOnce({ id: 'heads-up-info' });
    await announcePlannedStreamInfo(makeClient({ channel: { send } }));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenNthCalledWith(1, {
      content: 'youtube link',
      nonce: 'r-l-old-info',
      enforceNonce: true,
    });
    expect(send).toHaveBeenNthCalledWith(2, {
      content: 'stream info',
      nonce: 'r-i-old-info',
      enforceNonce: true,
    });
    expect(
      streamAnnouncementQueries.createStreamAnnouncement,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: 'heads-up-info',
        linkMessageId: 'heads-up-link',
        streamDateKey: occurrence.dateKey,
      }),
    );
    // A fresh caller uses the persisted latest announcement, not process memory.
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue({
      ...firstAnnouncement,
      messageId: 'heads-up-info',
      announcedAt: new Date(),
    });
    await announcePlannedStreamInfo(makeClient({ channel: { send } }));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not send a heads-up for a declined old announcement', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-01T17:50:00Z'));
    streamInfoService.getStreamInfo.mockResolvedValue({
      current: null,
      next: {
        dateKey: '2026-08-01',
        startAt: new Date('2026-08-01T18:10:00Z'),
        streamUrl: 'https://youtube.test/watch?v=planned',
      },
    });
    streamAnnouncementQueries.findStreamAnnouncementPlan.mockResolvedValue({
      automaticDecision: 'DECLINED',
    });
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue({
      announcedAt: new Date('2026-07-30T12:00:00Z'),
    });
    const send = vi.fn();
    await announcePlannedStreamInfo(makeClient({ channel: { send } }));
    expect(send).not.toHaveBeenCalled();
  });

  it('adds a later game video to the existing embed without another announcement ping', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-18T18:20:00.000Z'));
    const musicVideo = {
      title: 'Music picks + ACE COMBAT Later',
      url: 'https://youtube.test/music',
      actualStartAt: new Date('2026-09-18T18:10:00.000Z'),
      scheduledStartAt: new Date('2026-09-18T18:10:00.000Z'),
    };
    const gameVideo = {
      title: 'ACE COMBAT 7',
      url: 'https://youtube.test/game',
      actualStartAt: null,
      scheduledStartAt: new Date('2026-09-18T19:10:00.000Z'),
    };
    const occurrence = {
      dateKey: '2026-09-18',
      weekday: 'FRIDAY',
      startAt: musicVideo.actualStartAt,
      endAt: new Date('2026-09-18T22:30:00.000Z'),
      streamKind: 'MUSIC',
      musicMode: 'PATREON_CAPITALISM',
      title: 'Patreon Capitalism Stream',
      customTitle: null,
      musicTheme: null,
      gameName: 'Ace Combat 7: Skies Unknown',
      isCombined: true,
      streamUrl: musicVideo.url,
      videoTitle: musicVideo.title,
      videos: [musicVideo, gameVideo],
      streamIsLive: true,
      isOverride: true,
    };
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: occurrence,
      previous: null,
      next: null,
    });
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue({
      channelId: 'prod-channel',
      guildId: 'production-guild',
      linkMessageId: 'music-link-message',
      messageId: 'music-info-message',
      streamDateKey: occurrence.dateKey,
      streamInfoJson: JSON.stringify({
        timezone: 'America/Sao_Paulo',
        current: { ...occurrence, videos: [musicVideo] },
        previous: null,
        next: null,
      }),
      streamUrl: musicVideo.url,
    });
    const send = vi.fn();

    await announcePlannedStreamInfo(makeClient({ channel: { send } }));

    expect(
      streamAnnouncementChangeService.editTrackedAnnouncement,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: 'music-info-message',
        streamUrl: musicVideo.url,
        streamInfo: expect.objectContaining({
          current: expect.objectContaining({ videos: [musicVideo, gameVideo] }),
        }),
      }),
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('refreshes an existing announcement when combined status was newly detected', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-18T18:20:00.000Z'));
    const musicVideo = {
      title: 'Listening to YOUR Weekly Game Music Picks! (Silksong DLC later!)',
      url: 'https://youtube.test/music',
      actualStartAt: new Date('2026-09-18T18:10:00.000Z'),
      scheduledStartAt: new Date('2026-09-18T18:10:00.000Z'),
    };
    const occurrence = {
      dateKey: '2026-09-18',
      weekday: 'FRIDAY',
      startAt: musicVideo.actualStartAt,
      endAt: new Date('2026-09-18T22:30:00.000Z'),
      streamKind: 'MUSIC',
      musicMode: 'PATREON_CAPITALISM',
      title: 'Patreon Capitalism Stream',
      customTitle: null,
      musicTheme: null,
      gameName: 'Silksong',
      isCombined: true,
      streamUrl: musicVideo.url,
      videoTitle: musicVideo.title,
      videos: [musicVideo],
      streamIsLive: true,
      isOverride: true,
    };
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: occurrence,
      previous: null,
      next: null,
    });
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue({
      channelId: 'prod-channel',
      guildId: 'production-guild',
      linkMessageId: 'music-link-message',
      messageId: 'music-info-message',
      streamDateKey: occurrence.dateKey,
      streamInfoJson: JSON.stringify({
        timezone: 'America/Sao_Paulo',
        current: {
          ...occurrence,
          gameName: null,
          isCombined: false,
        },
        previous: null,
        next: null,
      }),
      streamUrl: musicVideo.url,
    });
    const send = vi.fn();

    await announcePlannedStreamInfo(makeClient({ channel: { send } }));

    expect(
      streamAnnouncementChangeService.editTrackedAnnouncement,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: 'music-info-message',
        streamUrl: musicVideo.url,
        streamInfo: expect.objectContaining({
          current: expect.objectContaining({
            gameName: 'Silksong',
            isCombined: true,
          }),
        }),
      }),
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('posts a replacement announcement when a second video starts within 25 minutes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-18T18:20:00.000Z'));
    const musicVideo = {
      title: 'Music picks + ACE COMBAT Later',
      url: 'https://youtube.test/music',
      actualStartAt: new Date('2026-09-18T18:10:00.000Z'),
      scheduledStartAt: new Date('2026-09-18T18:10:00.000Z'),
    };
    const replacementVideo = {
      title: 'Music picks continued',
      url: 'https://youtube.test/replacement',
      actualStartAt: new Date('2026-09-18T18:30:00.000Z'),
      scheduledStartAt: new Date('2026-09-18T18:30:00.000Z'),
    };
    const occurrence = {
      dateKey: '2026-09-18',
      weekday: 'FRIDAY',
      startAt: musicVideo.actualStartAt,
      endAt: new Date('2026-09-18T22:30:00.000Z'),
      streamKind: 'MUSIC',
      musicMode: 'PATREON_CAPITALISM',
      title: 'Patreon Capitalism Stream',
      customTitle: null,
      musicTheme: null,
      gameName: 'Ace Combat 7: Skies Unknown',
      isCombined: true,
      streamUrl: musicVideo.url,
      videoTitle: musicVideo.title,
      videos: [musicVideo, replacementVideo],
      streamIsLive: true,
      isOverride: true,
    };
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: occurrence,
      previous: null,
      next: null,
    });
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue({
      channelId: 'prod-channel',
      guildId: 'production-guild',
      linkMessageId: 'music-link-message',
      messageId: 'music-info-message',
      streamDateKey: occurrence.dateKey,
      streamInfoJson: JSON.stringify({
        timezone: 'America/Sao_Paulo',
        current: { ...occurrence, videos: [musicVideo] },
        previous: null,
        next: null,
      }),
      streamUrl: musicVideo.url,
    });
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: 'replacement-link-message' })
      .mockResolvedValueOnce({ id: 'replacement-info-message' });

    await announcePlannedStreamInfo(makeClient({ channel: { send } }));

    expect(send).toHaveBeenCalledTimes(2);
    expect(
      streamAnnouncementQueries.createStreamAnnouncement,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        linkMessageId: 'replacement-link-message',
        messageId: 'replacement-info-message',
        streamUrl: replacementVideo.url,
      }),
    );
    expect(
      streamAnnouncementChangeService.editTrackedAnnouncement,
    ).not.toHaveBeenCalled();
  });

  it('applies automatic combined detection before building the announcement', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-18T17:40:00.000Z'));
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: 'announcement-link-1' })
      .mockResolvedValueOnce({ id: 'announcement-info-1' });
    const plannedOccurrence = {
      dateKey: '2026-09-18',
      startAt: new Date('2026-09-18T18:10:00.000Z'),
      streamUrl: 'https://youtube.test/watch?v=planned',
      videoTitle: 'Listening to your music + AC7 Later',
    };
    const combinedOccurrence = {
      ...plannedOccurrence,
      gameName: 'Ace Combat 7',
      isCombined: true,
    };
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      next: plannedOccurrence,
    });
    streamCombinedService.automaticallyCombinePlannedStream.mockResolvedValue(
      combinedOccurrence,
    );

    await announcePlannedStreamInfo(makeClient({ channel: { send } }));

    expect(
      streamCombinedService.automaticallyCombinePlannedStream,
    ).toHaveBeenCalledWith(
      'production-guild',
      expect.objectContaining({
        streamUrl: 'https://youtube.test/watch?v=planned',
        videoTitle: 'Listening to your music + AC7 Later',
      }),
    );
    expect(
      streamInfoDiscord.buildStreamAnnouncementMessages,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        occurrence: combinedOccurrence,
        streamInfo: expect.objectContaining({
          next: expect.objectContaining({
            gameName: 'Ace Combat 7',
            isCombined: true,
          }),
        }),
      }),
    );
    expect(
      streamCombinedService.automaticallyCombinePlannedStream.mock
        .invocationCallOrder[0],
    ).toBeLessThan(send.mock.invocationCallOrder[0] ?? 0);
  });

  it('does not announce a scheduled stream before a URL is available', async () => {
    const send = vi.fn();
    const client = makeClient({ channel: { send } });
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      next: {
        dateKey: '2026-08-01',
        startAt: new Date('2026-08-01T18:10:00.000Z'),
      },
    });

    await announcePlannedStreamInfo(client);

    expect(send).not.toHaveBeenCalled();
  });

  it('does not automatically post a stream Abken declined', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-01T17:40:00.000Z'));
    const send = vi.fn();
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: {
        dateKey: '2026-08-01',
        startAt: new Date('2026-08-01T18:10:00.000Z'),
        streamUrl: 'https://youtube.test/watch?v=planned',
      },
    });
    streamAnnouncementQueries.findStreamAnnouncementPlan.mockResolvedValue({
      automaticDecision: 'DECLINED',
    });

    await announcePlannedStreamInfo(makeClient({ channel: { send } }));

    expect(send).not.toHaveBeenCalled();
    expect(streamReminderService.deliverStreamReminders).not.toHaveBeenCalled();
  });

  it('posts and records a confirmed public stream even days before its start', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-01T18:10:00.000Z'));
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: 'early-link' })
      .mockResolvedValueOnce({ id: 'early-info' });
    const client = makeClient({ channel: { send } });
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: {
        dateKey: '2026-08-07',
        weekday: 'FRIDAY',
        endAt: new Date('2026-08-07T22:10:00Z'),
        streamKind: 'GAME',
        musicMode: null,
        title: 'Game Stream',
        customTitle: null,
        musicTheme: null,
        gameName: 'Test',
        isOverride: false,
        startAt: new Date('2026-08-07T18:10:00.000Z'),
        streamUrl: 'https://youtube.test/watch?v=planned',
      },
    });

    await announcePlannedStreamInfo(client);

    expect(send).toHaveBeenCalledTimes(2);
    expect(
      streamAnnouncementQueries.createStreamAnnouncement,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: 'early-info',
        linkMessageId: 'early-link',
        streamDateKey: '2026-08-07',
        streamUrl: 'https://youtube.test/watch?v=planned',
      }),
    );
    streamAnnouncementQueries.findStreamAnnouncementByDate.mockResolvedValue({
      channelId: 'channel',
      messageId: 'early-info',
      linkMessageId: 'early-link',
      streamUrl: 'https://youtube.test/watch?v=planned',
      streamInfoJson:
        streamAnnouncementQueries.createStreamAnnouncement.mock.calls[0]?.[0]
          .streamInfoJson,
    });
    await announcePlannedStreamInfo(client);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('posts a manual staging preview with the example YouTube URL', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: 'staging-link' })
      .mockResolvedValueOnce({ id: 'staging-info' });
    const client = makeClient({ channel: { send } });
    const next = {
      dateKey: '2026-09-11',
      startAt: new Date('2026-09-11T18:10:00.000Z'),
    };
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      next,
    });

    await postStagingStreamAnnouncement(client);

    expect(
      streamInfoDiscord.buildStreamAnnouncementMessages,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        occurrence: expect.objectContaining({
          dateKey: '2026-09-11',
          streamUrl: 'https://www.youtube.com/watch?v=JtHjAIFQnqA',
        }),
        reminderCustomIdPrefix: 'stream-staging-reminder',
        userId: '255447271192264704',
      }),
    );
    expect(send).toHaveBeenCalledTimes(2);
    expect(
      streamAnnouncementQueries.createStreamAnnouncement,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        guildId: 'staging-guild',
        messageId: 'staging-info',
        linkMessageId: 'staging-link',
      }),
    );
  });

  it('sends one personal review reminder fifty minutes before an irregular stream', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-09T17:20:00.000Z'));
    const send = vi.fn().mockResolvedValue({ id: 'review-1' });
    const client = makeClient({ channel: { send } });
    const occurrence = {
      dateKey: '2026-09-09',
      startAt: new Date('2026-09-09T18:10:00.000Z'),
    };
    const streamInfo = {
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: occurrence,
    };
    streamInfoService.getStreamInfo.mockResolvedValue(streamInfo);
    streamInfoService.getStreamInfoForAnnouncementPreview.mockResolvedValue({
      ...streamInfo,
      current: occurrence,
      next: {
        dateKey: '2026-09-12',
        startAt: new Date('2026-09-12T18:10:00.000Z'),
      },
    });

    await sendStreamAnnouncementReviewReminder(client);

    expect(
      streamInfoDiscord.buildStreamAnnouncementReviewMessage,
    ).toHaveBeenCalledWith(
      '255447271192264704',
      expect.objectContaining({ current: occurrence }),
      occurrence,
    );
    expect(
      streamAnnouncementQueries.markStreamAnnouncementReviewSent,
    ).toHaveBeenCalledWith({
      guildId: 'production-guild',
      streamDateKey: '2026-09-09',
      messageId: 'review-1',
    });
  });

  it('does not repeat a personal review reminder already sent', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-11T17:20:00.000Z'));
    const send = vi.fn();
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      previous: null,
      next: {
        dateKey: '2026-09-11',
        startAt: new Date('2026-09-11T18:10:00.000Z'),
      },
    });
    streamAnnouncementQueries.findStreamAnnouncementPlan.mockResolvedValue({
      reviewReminderNotifiedAt: new Date(),
    });

    await sendStreamAnnouncementReviewReminder(
      makeClient({ channel: { send } }),
    );

    expect(send).not.toHaveBeenCalled();
  });

  it('registers the last stream info command message for a guild', async () => {
    await registerLastStreamInfoMessage({
      guildId: 'guild-1',
      channelId: 'channel-1',
      message: { id: 'message-1' } as Message,
    });

    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).toHaveBeenCalledWith({
      guildId: 'guild-1',
      channelId: 'channel-1',
      messageId: 'message-1',
    });
  });

  it('does not fail stream info registration when storing the pointer fails', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    streamInfoMessageQueries.upsertLastStreamInfoMessage.mockRejectedValue(
      new Error('missing StreamInfoMessage table'),
    );

    await registerLastStreamInfoMessage({
      guildId: 'guild-1',
      channelId: 'channel-1',
      message: { id: 'message-1' } as Message,
    });

    expect(consoleError).toHaveBeenCalledWith(
      'Failed to store stream info message',
      expect.any(Error),
    );

    consoleError.mockRestore();
  });

  it('skips registration when Discord did not return a message', async () => {
    await registerLastStreamInfoMessage({
      guildId: 'guild-1',
      channelId: 'channel-1',
      message: undefined,
    });

    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).not.toHaveBeenCalled();
  });

  it('keeps the original eye and creepypasta accent when refreshing public stream info', async () => {
    const eye = '<a:eye:1558676165785419866>';
    const message = makeMessage();
    const existing = new ContainerBuilder()
      .setAccentColor(0x8b0000)
      .addTextDisplayComponents((text) =>
        text.setContent(`# ${eye} Stream Info`),
      );
    Object.assign(message, { components: [existing] });
    vi.mocked(getBotSeasonalTheme).mockResolvedValueOnce(
      getSeasonalTheme('halloween'),
    );
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info').setColor(0xff3131),
    );
    await refreshStreamInfoMessage({
      client: makeClient({
        channel: { messages: { fetch: vi.fn().mockResolvedValue(message) } },
      }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
    });
    expect(message.edit).toHaveBeenCalledWith(
      expect.objectContaining({
        components: [
          expect.objectContaining({
            accentColor: 0x8b0000,
            components: [
              expect.objectContaining({ content: `# ${eye} Stream Info` }),
            ],
          }),
        ],
      }),
    );
  });

  it('refreshes a stored stream info message', async () => {
    const message = makeMessage();
    const channel = {
      messages: {
        fetch: vi.fn().mockResolvedValue(message),
      },
    };
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder()
        .setTitle('Stream Info')
        .addFields({ name: 'Current stream', value: 'Live now' }),
    );

    await refreshStreamInfoMessage({
      client: makeClient({ channel }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
    });

    expect(channel.messages.fetch).toHaveBeenCalledWith('message-1');
    expect(embeddedAppDiscord.buildEmbeddedAppStatsButton).toHaveBeenCalledWith(
      'guild-1',
    );
    expect(message.edit).toHaveBeenCalledWith(
      expect.objectContaining({
        allowedMentions: { parse: [] },
        components: expect.any(Array),
      }),
    );
  });

  it('keeps the Stats button when refreshing a message inside a thread', async () => {
    const message = makeMessage(true);
    const statsButton = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('stats-button')
        .setLabel('Stats')
        .setStyle(ButtonStyle.Primary),
    );
    const channel = {
      messages: {
        fetch: vi.fn().mockResolvedValue(message),
      },
    };
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info'),
    );
    embeddedAppDiscord.buildEmbeddedAppStatsButton.mockReturnValue(statsButton);

    await refreshStreamInfoMessage({
      client: makeClient({ channel }),
      pointer: {
        guildId: 'production-guild',
        channelId: 'thread-1',
        messageId: 'message-1',
      },
    });

    expect(embeddedAppDiscord.buildEmbeddedAppStatsButton).toHaveBeenCalledWith(
      'production-guild',
    );
    expect(message.edit).toHaveBeenCalledWith(
      expect.objectContaining({
        components: expect.arrayContaining([
          expect.objectContaining({
            components: [
              expect.objectContaining({
                data: expect.objectContaining({ custom_id: 'stats-button' }),
              }),
            ],
          }),
        ]),
      }),
    );
  });

  it('does not deliver reminders while refreshing a general stream info message', async () => {
    const message = makeMessage();
    const channel = {
      messages: {
        fetch: vi.fn().mockResolvedValue(message),
      },
    };
    const nextOccurrence = {
      dateKey: '2026-07-10',
      streamUrl: 'https://youtube.test/watch?v=stream',
      videoTitle: 'Upcoming stream',
      streamIsLive: false,
    };
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: null,
      next: nextOccurrence,
    });
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder()
        .setTitle('Stream Info')
        .addFields({ name: 'Next stream', value: 'Soon' }),
    );

    const client = makeClient({ channel });
    await refreshStreamInfoMessage({
      client,
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
    });

    expect(streamReminderService.deliverStreamReminders).not.toHaveBeenCalled();
  });

  it('restores temporary reminder controls when refreshing general stream info messages', async () => {
    const message = makeMessage();
    const channel = {
      messages: {
        fetch: vi.fn().mockResolvedValue(message),
      },
    };
    const reminderOccurrence = {
      dateKey: '2026-07-03',
      streamUrl: 'https://youtube.test/watch?v=stream',
      videoTitle: 'Upcoming stream',
      streamIsLive: false,
    };
    streamInfoService.getStreamInfo.mockResolvedValue({
      timezone: 'America/Sao_Paulo',
      current: reminderOccurrence,
      next: null,
    });
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder()
        .setTitle('Stream Info')
        .addFields({ name: 'Current stream', value: 'Starting soon' }),
    );
    const reminderButton = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('stream-reminder:2026-07-03')
        .setLabel('Remind Me')
        .setStyle(ButtonStyle.Primary),
    );
    streamReminderUtils.getStreamReminderOccurrence.mockReturnValue(
      reminderOccurrence,
    );
    streamInfoDiscord.buildStreamReminderButton.mockReturnValue(reminderButton);

    await refreshStreamInfoMessage({
      client: makeClient({ channel }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
    });

    expect(streamInfoDiscord.buildStreamReminderButton).toHaveBeenCalledWith(
      reminderOccurrence,
    );
    expect(message.edit).toHaveBeenCalledWith(
      expect.objectContaining({
        components: expect.arrayContaining([
          expect.objectContaining({
            components: expect.arrayContaining([
              expect.objectContaining({
                data: expect.objectContaining({
                  custom_id: 'stream-reminder:2026-07-03',
                }),
              }),
            ]),
          }),
        ]),
      }),
    );
  });

  it('forgets a stored message when Discord says it no longer exists', async () => {
    const channel = {
      messages: {
        fetch: vi.fn().mockRejectedValue({ code: 10008 }),
      },
    };

    await refreshStreamInfoMessage({
      client: makeClient({ channel }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
    });

    expect(
      streamInfoMessageQueries.deleteLastStreamInfoMessage,
    ).toHaveBeenCalledWith('message-1');
  });

  it('forgets a stored message when the channel is not message-backed', async () => {
    await refreshStreamInfoMessage({
      client: makeClient({ channel: null }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
    });

    expect(
      streamInfoMessageQueries.deleteLastStreamInfoMessage,
    ).toHaveBeenCalledWith('message-1');
  });

  it('logs unexpected refresh failures without forgetting the pointer', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const channel = {
      messages: {
        fetch: vi.fn().mockRejectedValue(new Error('Discord is tired')),
      },
    };

    await refreshStreamInfoMessage({
      client: makeClient({ channel }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
    });

    expect(consoleError).toHaveBeenCalledWith(
      'Failed to refresh stream info message',
      expect.any(Error),
    );
    expect(
      streamInfoMessageQueries.deleteLastStreamInfoMessage,
    ).not.toHaveBeenCalled();

    consoleError.mockRestore();
  });

  it('refreshes every stored stream info message', async () => {
    const message = makeMessage();
    const channel = {
      messages: {
        fetch: vi.fn().mockResolvedValue(message),
      },
    };
    streamInfoMessageQueries.findLastStreamInfoMessages.mockResolvedValue([
      {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
      {
        guildId: 'guild-2',
        channelId: 'channel-2',
        messageId: 'message-2',
      },
    ]);
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info'),
    );

    await refreshLastStreamInfoMessages(makeClient({ channel }));

    expect(
      streamInfoMessageQueries.deleteExpiredStreamInfoMessages,
    ).toHaveBeenCalledWith(expect.any(Date));
    expect(
      streamInfoMessageQueries.findLastStreamInfoMessages,
    ).toHaveBeenCalledWith(expect.any(Date));
    expect(message.edit).toHaveBeenCalledTimes(2);
  });

  it('immediately refreshes every stored stream info message for one guild', async () => {
    const message = makeMessage();
    const channel = {
      messages: { fetch: vi.fn().mockResolvedValue(message) },
    };
    streamInfoMessageQueries.findLastStreamInfoMessagesForGuild.mockResolvedValue(
      [
        {
          guildId: 'guild-1',
          channelId: 'channel-1',
          messageId: 'message-1',
        },
        {
          guildId: 'guild-1',
          channelId: 'channel-2',
          messageId: 'message-2',
        },
      ],
    );
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info'),
    );

    await refreshGuildStreamInfoMessages({
      client: makeClient({ channel }),
      guildId: 'guild-1',
    });

    expect(
      streamInfoMessageQueries.findLastStreamInfoMessagesForGuild,
    ).toHaveBeenCalledWith('guild-1', expect.any(Date));
    expect(message.edit).toHaveBeenCalledTimes(2);
  });

  it('adopts and refreshes an existing stream info message from recent bot messages', async () => {
    const message = {
      ...makeMessage(),
      author: {
        id: 'bot-1',
      },
      embeds: [],
      components: [
        {
          components: [{ content: '# Stream Info' }],
        },
      ],
    } as unknown as Message;
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Map([['message-1', message]]))
      .mockResolvedValueOnce(message);
    const channel = {
      messages: {
        fetch,
      },
    };
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info'),
    );

    await adoptLastStreamInfoMessage({
      client: makeClient({ channel }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
      },
    });

    expect(fetch).toHaveBeenCalledWith({ limit: 25 });
    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).toHaveBeenCalledWith({
      guildId: 'guild-1',
      channelId: 'channel-1',
      messageId: 'message-1',
    });
    expect(message.edit).toHaveBeenCalled();
  });

  it('still edits an adopted stream info message when storing the pointer fails', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const message = {
      ...makeMessage(),
      author: {
        id: 'bot-1',
      },
      embeds: [{ title: 'Stream Info' }],
      components: [],
    } as unknown as Message;
    const channel = {
      messages: {
        fetch: vi.fn().mockResolvedValue(new Map([['message-1', message]])),
      },
    };
    streamInfoMessageQueries.upsertLastStreamInfoMessage.mockRejectedValue(
      new Error('missing StreamInfoMessage table'),
    );
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info'),
    );

    await adoptLastStreamInfoMessage({
      client: makeClient({ channel }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
      },
    });

    expect(message.edit).toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to store adopted stream info message',
      expect.any(Error),
    );

    consoleError.mockRestore();
  });

  it('skips adoption when the bot user is not ready yet', async () => {
    await adoptLastStreamInfoMessage({
      client: makeClient({ channel: null, botUserId: null }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
      },
    });

    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).not.toHaveBeenCalled();
  });

  it('skips adoption when no recent bot stream info message is found', async () => {
    const userMessage = {
      id: 'message-1',
      author: {
        id: 'user-1',
      },
      embeds: [{ title: 'Stream Info' }],
      components: [],
    } as unknown as Message;
    const botOtherMessage = {
      id: 'message-2',
      author: {
        id: 'bot-1',
      },
      embeds: [],
      components: [{ components: [{ content: '# Other Info' }] }],
    } as unknown as Message;
    const channel = {
      messages: {
        fetch: vi.fn().mockResolvedValue(
          new Map([
            ['message-1', userMessage],
            ['message-2', botOtherMessage],
          ]),
        ),
      },
    };

    await adoptLastStreamInfoMessage({
      client: makeClient({ channel }),
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
      },
    });

    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).not.toHaveBeenCalled();
  });

  it('logs adoption failures without throwing', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const client = {
      user: {
        id: 'bot-1',
      },
      channels: {
        fetch: vi.fn().mockRejectedValue(new Error('Discord is still waking')),
      },
    } as unknown as Client;

    await adoptLastStreamInfoMessage({
      client,
      pointer: {
        guildId: 'guild-1',
        channelId: 'channel-1',
      },
    });

    expect(consoleError).toHaveBeenCalledWith(
      'Failed to adopt stream info message',
      expect.any(Error),
    );

    consoleError.mockRestore();
  });

  it('adopts untracked channels from recent streaminfo command logs', async () => {
    const message = {
      ...makeMessage(),
      author: {
        id: 'bot-1',
      },
      embeds: [{ title: 'Stream Info' }],
      components: [],
    } as unknown as Message;
    const channel = {
      messages: {
        fetch: vi
          .fn()
          .mockResolvedValueOnce(new Map([['message-1', message]]))
          .mockResolvedValueOnce(new Map([['message-1', message]]))
          .mockResolvedValueOnce(new Map([['message-1', message]])),
      },
    };
    streamInfoMessageQueries.findLastStreamInfoMessages.mockResolvedValue([]);
    streamInfoMessageQueries.findLatestStreamInfoCommandTargets.mockResolvedValue(
      [
        {
          guildId: 'guild-1',
          channelId: 'channel-1',
        },
        {
          guildId: 'guild-1',
          channelId: 'channel-2',
        },
      ],
    );
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info'),
    );

    await refreshLastStreamInfoMessages(makeClient({ channel }));

    expect(
      streamInfoMessageQueries.findLatestStreamInfoCommandTargets,
    ).toHaveBeenCalledWith(expect.any(Date));
    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).toHaveBeenCalledWith({
      guildId: 'guild-1',
      channelId: 'channel-1',
      messageId: 'message-1',
    });
    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).toHaveBeenCalledWith({
      guildId: 'guild-1',
      channelId: 'channel-2',
      messageId: 'message-1',
    });
  });

  it('does not adopt command-log targets whose channel already has a stored message', async () => {
    const message = makeMessage();
    const channel = {
      messages: {
        fetch: vi
          .fn()
          .mockResolvedValueOnce(message)
          .mockResolvedValueOnce(
            new Map([
              [
                'message-1',
                {
                  ...message,
                  author: {
                    id: 'bot-1',
                  },
                  embeds: [{ title: 'Stream Info' }],
                  components: [],
                } as unknown as Message,
              ],
            ]),
          )
          .mockResolvedValueOnce(message),
      },
    };
    streamInfoMessageQueries.findLastStreamInfoMessages.mockResolvedValue([
      {
        guildId: 'guild-1',
        channelId: 'channel-1',
        messageId: 'message-1',
      },
    ]);
    streamInfoMessageQueries.findLatestStreamInfoCommandTargets.mockResolvedValue(
      [
        {
          guildId: 'guild-1',
          channelId: 'channel-1',
        },
        {
          guildId: 'guild-1',
          channelId: 'channel-2',
        },
      ],
    );
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info'),
    );

    await refreshLastStreamInfoMessages(makeClient({ channel }));

    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).toHaveBeenCalledTimes(1);
    expect(
      streamInfoMessageQueries.upsertLastStreamInfoMessage,
    ).toHaveBeenCalledWith({
      guildId: 'guild-1',
      channelId: 'channel-2',
      messageId: 'message-1',
    });
  });

  it('uses a 24 hour cutoff for stored messages and command-log adoption', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-19T12:00:00.000Z'));
    streamInfoMessageQueries.findLastStreamInfoMessages.mockResolvedValue([]);
    streamInfoMessageQueries.findLatestStreamInfoCommandTargets.mockResolvedValue(
      [],
    );

    await refreshLastStreamInfoMessages(makeClient({ channel: null }));

    expect(
      streamInfoMessageQueries.deleteExpiredStreamInfoMessages,
    ).toHaveBeenCalledWith(new Date('2026-06-18T12:00:00.000Z'));
    expect(
      streamInfoMessageQueries.findLastStreamInfoMessages,
    ).toHaveBeenCalledWith(new Date('2026-06-18T12:00:00.000Z'));
    expect(
      streamInfoMessageQueries.findLatestStreamInfoCommandTargets,
    ).toHaveBeenCalledWith(new Date('2026-06-18T12:00:00.000Z'));
  });

  it('continues adoption when the stream info message table is missing', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const message = {
      ...makeMessage(),
      author: {
        id: 'bot-1',
      },
      embeds: [{ title: 'Stream Info' }],
      components: [],
    } as unknown as Message;
    const channel = {
      messages: {
        fetch: vi.fn().mockResolvedValue(new Map([['message-1', message]])),
      },
    };
    streamInfoMessageQueries.deleteExpiredStreamInfoMessages.mockRejectedValue(
      new Error('missing StreamInfoMessage table'),
    );
    streamInfoMessageQueries.findLastStreamInfoMessages.mockRejectedValue(
      new Error('missing StreamInfoMessage table'),
    );
    streamInfoMessageQueries.findLatestStreamInfoCommandTargets.mockResolvedValue(
      [
        {
          guildId: 'guild-1',
          channelId: 'channel-1',
        },
      ],
    );
    streamInfoDiscord.buildStreamInfoEmbed.mockReturnValue(
      new EmbedBuilder().setTitle('Stream Info'),
    );

    await refreshLastStreamInfoMessages(makeClient({ channel }));

    expect(message.edit).toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to delete expired stream info messages',
      expect.any(Error),
    );
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to load stored stream info messages',
      expect.any(Error),
    );

    consoleError.mockRestore();
  });
});
