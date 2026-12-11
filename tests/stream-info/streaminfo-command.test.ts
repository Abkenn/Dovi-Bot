import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({
  assertCommandAccess: vi.fn(),
  buildEmbeddedAppStatsButton: vi.fn(),
  buildStreamInfoEmbed: vi.fn(),
  buildStreamReminderButton: vi.fn(),
  editReply: vi.fn(),
  getStreamInfo: vi.fn(),
  getStreamInfoEmbed: vi.fn(),
  getStreamReminderOccurrence: vi.fn(),
  mergeButtonActionRows: vi.fn(),
  registerLastStreamInfoMessage: vi.fn(),
  runCommand: vi.fn(),
}));

vi.mock('@sapphire/framework', () => ({
  Command: class Command {
    public constructor(_context: unknown, options: Record<string, unknown>) {
      Object.assign(this, options);
    }
  },
}));
vi.mock('../../src/config/discord-command-guards', () => ({
  assertCommandAccess: dependencies.assertCommandAccess,
}));
vi.mock('../../src/config/discord-access', () => ({
  ADMIN_COMMAND_PERMISSION: 32n,
  COMMAND_REGISTRATION_GUILDS: { PUBLIC: [] },
  BOT_GUILDS: {
    STAGING_ENV: 'staging-guild',
    PROD_ENV: 'production-guild',
  },
}));
vi.mock('../../src/config/discord-command-metadata', () => ({
  COMMAND_METADATA: {
    HELP: {
      name: 'help',
      description: 'Browse help topics.',
      guildIds: ['staging-guild', 'production-guild'],
    },
    STREAM_INFO: {
      name: 'streaminfo',
      description: 'Shows stream information.',
      guildIds: ['staging-guild', 'production-guild'],
    },
    DAVI_STREAM_INFO: {
      name: 'davistreaminfo',
      description: 'Shows production stream information.',
      guildIds: ['staging-guild'],
    },
  },
}));
vi.mock('../../src/modules/command-runner/run-command', () => ({
  EPHEMERAL_COMMAND_REPLY: { flags: MessageFlags.Ephemeral },
  runCommand: dependencies.runCommand,
}));
vi.mock('../../src/modules/embedded-app/embedded-app-stats.discord', () => ({
  buildEmbeddedAppStatsButton: dependencies.buildEmbeddedAppStatsButton,
}));
vi.mock('../../src/modules/discord/component-embed', () => ({
  mergeButtonActionRows: dependencies.mergeButtonActionRows,
}));
vi.mock('../../src/modules/stream-info/stream-info.discord', () => ({
  buildStreamInfoEmbed: dependencies.buildStreamInfoEmbed,
  buildStreamReminderButton: dependencies.buildStreamReminderButton,
  getStreamInfoEmbed: dependencies.getStreamInfoEmbed,
}));
vi.mock('../../src/modules/stream-info/stream-info.service', () => ({
  getStreamInfo: dependencies.getStreamInfo,
}));
vi.mock(
  '../../src/modules/stream-info/stream-info-message-updater.service',
  () => ({
    registerLastStreamInfoMessage: dependencies.registerLastStreamInfoMessage,
  }),
);
vi.mock('../../src/modules/stream-info/stream-reminder.utils', () => ({
  getStreamReminderOccurrence: dependencies.getStreamReminderOccurrence,
}));

import { DaviStreamInfoCommand } from '../../src/commands/davistreaminfo';
import { HelpCommand } from '../../src/commands/help';
import { StreamInfoCommand } from '../../src/commands/streaminfo';

const makeInteraction = (isPrivate: boolean | null, isThread = false) => ({
  channelId: isThread ? 'thread-1' : 'channel-1',
  channel: {
    isThread: () => isThread,
  },
  options: {
    getBoolean: vi.fn().mockReturnValue(isPrivate),
  },
});

describe('/streaminfo response privacy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dependencies.getStreamInfo.mockResolvedValue({ current: null, next: null });
    dependencies.getStreamReminderOccurrence.mockReturnValue(null);
    dependencies.buildStreamInfoEmbed.mockReturnValue({ title: 'Stream Info' });
    dependencies.buildStreamReminderButton.mockReturnValue(null);
    dependencies.buildEmbeddedAppStatsButton.mockReturnValue({
      type: 'stats-button',
    });
    dependencies.editReply.mockResolvedValue({ id: 'message-1' });
    dependencies.registerLastStreamInfoMessage.mockResolvedValue(undefined);
    dependencies.mergeButtonActionRows.mockReturnValue({ type: 'merged-row' });
    dependencies.runCommand.mockImplementation(async (options) => {
      options.beforeDefer();
      return options.run({
        editReply: dependencies.editReply,
        preflight: 'production-guild',
      });
    });
  });

  it('registers the optional private boolean globally', () => {
    const setRequired = vi.fn().mockReturnThis();
    const setDescription = vi.fn().mockReturnValue({ setRequired });
    const setName = vi.fn().mockReturnValue({ setDescription });
    const option = { setName };
    const addBooleanOption = vi.fn((configure) => {
      configure(option);
      return builder;
    });
    const builder = {
      setName: vi.fn().mockReturnThis(),
      setDescription: vi.fn().mockReturnThis(),
      addBooleanOption,
    };
    const registerChatInputCommand = vi.fn((configure) => configure(builder));
    const command = new StreamInfoCommand({} as never, {});

    command.registerApplicationCommands({ registerChatInputCommand } as never);

    expect(registerChatInputCommand).toHaveBeenCalledWith(
      expect.any(Function),
      {
        guildIds: [],
      },
    );
    expect(builder.setName).toHaveBeenCalledWith('streaminfo');
    expect(setName).toHaveBeenCalledWith('private');
    expect(setDescription).toHaveBeenCalledWith(
      'Only you can see the response',
    );
    expect(setRequired).toHaveBeenCalledWith(false);
  });

  it('registers help globally with its existing topic autocomplete', () => {
    const builder = new SlashCommandBuilder();
    const registerChatInputCommand = vi.fn((configure) => configure(builder));
    const command = new HelpCommand({} as never, {});

    command.registerApplicationCommands({ registerChatInputCommand } as never);

    expect(registerChatInputCommand).toHaveBeenCalledWith(
      expect.any(Function),
      { guildIds: [] },
    );
    expect(builder.toJSON()).toMatchObject({
      name: 'help',
      options: [{ name: 'topic', autocomplete: true }],
    });
  });

  it('uses an ephemeral response that is not registered for background edits', async () => {
    const interaction = makeInteraction(true);

    await StreamInfoCommand.prototype.chatInputRun.call(
      { name: 'streaminfo' },
      interaction as never,
    );

    expect(dependencies.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        deferReplyOptions: { flags: MessageFlags.Ephemeral },
      }),
    );
    expect(dependencies.buildEmbeddedAppStatsButton).toHaveBeenCalledWith(
      'production-guild',
    );
    expect(dependencies.registerLastStreamInfoMessage).not.toHaveBeenCalled();
    expect(dependencies.assertCommandAccess).toHaveBeenCalledWith(
      interaction,
      expect.objectContaining({ name: 'streaminfo' }),
    );
  });

  it('keeps a public normal-channel response registered for background edits', async () => {
    const interaction = makeInteraction(null);
    dependencies.buildEmbeddedAppStatsButton.mockReturnValue(null);

    await StreamInfoCommand.prototype.chatInputRun.call(
      { name: 'streaminfo' },
      interaction as never,
    );

    expect(dependencies.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({ deferReplyOptions: {} }),
    );
    expect(dependencies.registerLastStreamInfoMessage).toHaveBeenCalledWith({
      guildId: 'production-guild',
      channelId: 'channel-1',
      message: { id: 'message-1' },
    });
  });

  it('includes the temporary reminder and Stats buttons in thread responses', async () => {
    const interaction = makeInteraction(false, true);
    const reminderOccurrence = { dateKey: '2026-09-18' };
    const reminderButton = { type: 'reminder-button' };
    dependencies.getStreamReminderOccurrence.mockReturnValue(
      reminderOccurrence,
    );
    dependencies.buildStreamReminderButton.mockReturnValue(reminderButton);

    await StreamInfoCommand.prototype.chatInputRun.call(
      { name: 'streaminfo' },
      interaction as never,
    );

    expect(dependencies.buildEmbeddedAppStatsButton).toHaveBeenCalledWith(
      'production-guild',
    );
    expect(dependencies.buildStreamReminderButton).toHaveBeenCalledWith(
      reminderOccurrence,
    );
    expect(dependencies.mergeButtonActionRows).toHaveBeenCalledWith([
      reminderButton,
      { type: 'stats-button' },
    ]);
    expect(dependencies.editReply).toHaveBeenCalledWith(
      expect.objectContaining({
        components: [{ type: 'merged-row' }],
      }),
    );
  });

  it('includes the temporary reminder button in normal production channels', async () => {
    const reminderOccurrence = { dateKey: '2026-09-18' };
    const reminderButton = { type: 'reminder-button' };
    const statsButton = { type: 'stats-button' };
    dependencies.getStreamReminderOccurrence.mockReturnValue(
      reminderOccurrence,
    );
    dependencies.buildStreamReminderButton.mockReturnValue(reminderButton);
    dependencies.buildEmbeddedAppStatsButton.mockReturnValue(statsButton);
    await StreamInfoCommand.prototype.chatInputRun.call(
      { name: 'streaminfo' },
      makeInteraction(false) as never,
    );

    expect(dependencies.mergeButtonActionRows).toHaveBeenCalledWith([
      reminderButton,
      statsButton,
    ]);
    expect(dependencies.editReply).toHaveBeenCalledWith(
      expect.objectContaining({ components: [{ type: 'merged-row' }] }),
    );
  });
});

it('includes the production monthly slot in the private /davistreaminfo reply', async () => {
  vi.clearAllMocks();
  const streamInfo = {
    current: null,
    next: null,
    lastFridayThisMonth: {
      startAt: new Date('2026-12-23T18:10:00Z'),
      title: 'Capitalism Stream',
    },
  };
  const embed = {
    title: 'Stream Info',
    fields: [{ name: 'Monthly Capitalism Stream' }],
  };
  dependencies.getStreamInfo.mockResolvedValue(streamInfo);
  dependencies.buildStreamInfoEmbed.mockReturnValue(embed);
  dependencies.buildEmbeddedAppStatsButton.mockReturnValue(null);
  dependencies.runCommand.mockImplementation(async (options) =>
    options.run({
      editReply: dependencies.editReply,
      preflight: 'staging-guild',
    }),
  );
  const command = new DaviStreamInfoCommand({} as never, {});

  await command.chatInputRun({} as never);

  expect(dependencies.runCommand).toHaveBeenCalledWith(
    expect.objectContaining({
      deferReplyOptions: { flags: MessageFlags.Ephemeral },
    }),
  );
  expect(dependencies.getStreamInfo).toHaveBeenCalledWith('production-guild');
  expect(dependencies.buildStreamInfoEmbed).toHaveBeenCalledWith(
    streamInfo,
    true,
  );
  expect(dependencies.editReply).toHaveBeenCalledWith({
    embeds: [embed],
    components: [],
  });
});
