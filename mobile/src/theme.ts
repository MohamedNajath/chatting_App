export type ThemeMode = 'light' | 'dark' | 'system';

export interface AppTheme {
  isDark: boolean;
  colors: {
    background: string;
    surface: string;
    surfaceElevated: string;
    surfaceMuted: string;
    border: string;
    text: string;
    textSecondary: string;
    textMuted: string;
    primary: string;
    primarySoft: string;
    primaryText: string;
    accent: string;
    online: string;
    danger: string;
    dangerSoft: string;
    warning: string;
    bubbleOut: string;
    bubbleOutText: string;
    bubbleOutMeta: string;
    bubbleIn: string;
    bubbleInText: string;
    bubbleInMeta: string;
    readTick: string;
    unreadBadge: string;
    unreadBadgeText: string;
    inputBg: string;
    overlay: string;
    systemChipBg: string;
    systemChipText: string;
  };
  radius: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
    pill: number;
  };
}

export const LIGHT_THEME: AppTheme = {
  isDark: false,
  colors: {
    background: '#F4F6FA',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceMuted: '#EDF1F7',
    border: '#E2E8F0',
    text: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#8896AB',
    primary: '#2563EB',
    primarySoft: '#EBF2FF',
    primaryText: '#FFFFFF',
    accent: '#0D9488',
    online: '#16A34A',
    danger: '#DC2626',
    dangerSoft: '#FEE2E2',
    warning: '#D97706',
    bubbleOut: '#2563EB',
    bubbleOutText: '#FFFFFF',
    bubbleOutMeta: 'rgba(255,255,255,0.78)',
    bubbleIn: '#FFFFFF',
    bubbleInText: '#0F172A',
    bubbleInMeta: '#64748B',
    readTick: '#93C5FD',
    unreadBadge: '#2563EB',
    unreadBadgeText: '#FFFFFF',
    inputBg: '#F1F5F9',
    overlay: 'rgba(15, 23, 42, 0.45)',
    systemChipBg: '#E2E8F0',
    systemChipText: '#475569',
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 18,
    xl: 24,
    pill: 999,
  },
};

export const DARK_THEME: AppTheme = {
  isDark: true,
  colors: {
    background: '#0B1120',
    surface: '#111827',
    surfaceElevated: '#1E293B',
    surfaceMuted: '#1A2235',
    border: '#253147',
    text: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#7C8CA5',
    primary: '#3B82F6',
    primarySoft: '#172554',
    primaryText: '#FFFFFF',
    accent: '#14B8A6',
    online: '#22C55E',
    danger: '#EF4444',
    dangerSoft: '#3B161B',
    warning: '#F59E0B',
    bubbleOut: '#2563EB',
    bubbleOutText: '#FFFFFF',
    bubbleOutMeta: 'rgba(255,255,255,0.76)',
    bubbleIn: '#1E293B',
    bubbleInText: '#F1F5F9',
    bubbleInMeta: '#94A3B8',
    readTick: '#7DD3FC',
    unreadBadge: '#3B82F6',
    unreadBadgeText: '#FFFFFF',
    inputBg: '#1A2235',
    overlay: 'rgba(2, 6, 23, 0.65)',
    systemChipBg: '#1E293B',
    systemChipText: '#94A3B8',
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 18,
    xl: 24,
    pill: 999,
  },
};

export const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🔥'];

export const EMOJI_CATEGORIES = [
  {
    id: 'smileys',
    label: '😀',
    title: 'Smileys',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉',
      '😍', '🥰', '😘', '😋', '😎', '🤩', '🥳', '🤔', '🤗', '🤫', '😴', '😮',
      '😢', '😭', '😤', '🤯', '🥶', '🥵', '😬', '🙄', '😌', '😏', '😇', '🥺',
    ],
  },
  {
    id: 'gestures',
    label: '👋',
    title: 'Gestures',
    emojis: [
      '👋', '🤚', '✋', '👌', '🤌', '✌️', '🤞', '🤟', '🤘', '🤙', '👍', '👎',
      '✊', '👊', '🤛', '🤜', '👏', '🙌', '👐', '🤝', '🙏', '💪', '✍️', '🫡',
    ],
  },
  {
    id: 'hearts',
    label: '❤️',
    title: 'Hearts',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❤️‍🔥', '💕',
      '💞', '💓', '💗', '💖', '💘', '💝', '✨', '⭐', '🌟', '💫', '🔥', '💯',
    ],
  },
  {
    id: 'objects',
    label: '🚀',
    title: 'Activity',
    emojis: [
      '🚀', '🎉', '🎊', '🎈', '🎁', '🏆', '🎯', '🎮', '🎧', '🎵', '📸', '📱',
      '💻', '⚡', '☕', '🍕', '🍔', '🍩', '🌍', '✈️', '🏖️', '🌙', '☀️', '🌈',
    ],
  },
];
