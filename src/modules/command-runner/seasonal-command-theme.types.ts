export type SeasonalReplyCadence = {
  every: number;
  first: boolean;
  repeats: 'allow' | 'skip' | 'normal-and-reset';
};

export type SeasonalDateRange = {
  theme: string;
  // Use MM-DD for annual events or YYYY-MM-DD for a year-specific holiday.
  start: string;
  end: string;
};

export type SeasonalScheduleEntry =
  | SeasonalDateRange
  | {
      theme: string;
      dates: (year: number) => Pick<SeasonalDateRange, 'start' | 'end'>;
    };

export type SeasonalTheme = {
  id: string;
  accentColor: number;
  emoji: string;
  embed: SeasonalReplyCadence;
  text: SeasonalReplyCadence;
  avatar?: SeasonalAvatar;
  effects?: {
    emojiLifetimeMs: number;
    activityButton?: {
      delayMs: number;
      durationMs: number;
      cycleMs?: number;
      visibleMs?: number;
      maxButtons?: number;
    };
    titlePulse?: SeasonalTitlePulse;
  };
};

export type SeasonalTitlePulse = {
  visibleMs: number;
  minIntervalMs: number;
  maxIntervalMs: number;
  lifetimeMs: number;
};

export type SeasonalReplySelectionInput = {
  scope: string;
  userId: string;
  kind: 'embed' | 'text';
  theme: SeasonalTheme;
};

export type SeasonalAvatar = {
  environments: readonly ('STAGING_ENV' | 'PROD_ENV')[];
  image: URL;
  // Optional event asset used between random windows; otherwise inherit global avatar.
  outsideWindowImage?: URL;
  schedule:
    | { mode: 'continuous' }
    | { mode: 'random-window'; intervalMs: number; durationMs: number };
};
