import { Platform } from 'react-native';

export const colors = {
  // Backgrounds
  background: '#f8fafc',      // slate-50
  surface: '#ffffff',
  surfaceHover: '#f1f5f9',    // slate-100
  surfaceActive: '#e2e8f0',   // slate-200
  
  // Primary (matching web indigo-600/blue-600)
  primary: '#4f46e5',         // indigo-600
  primaryLight: '#eef2ff',    // indigo-50
  primaryDark: '#4338ca',     // indigo-700
  primaryMuted: '#c7d2fe',    // indigo-200
  
  // Accent
  accent: '#2563eb',          // blue-600
  accentLight: '#eff6ff',     // blue-50
  accentDark: '#1d4ed8',      // blue-700
  
  // Text
  textPrimary: '#0f172a',     // slate-900
  textSecondary: '#64748b',   // slate-500
  textMuted: '#94a3b8',       // slate-400
  textInverse: '#ffffff',
  
  // Borders
  border: '#e2e8f0',          // slate-200
  borderLight: '#f1f5f9',     // slate-100
  borderDark: '#cbd5e1',      // slate-300
  
  // Status
  success: '#16a34a',         // green-600
  successLight: '#dcfce7',    // green-100
  error: '#dc2626',           // red-600
  errorLight: '#fee2e2',      // red-100
  warning: '#f59e0b',         // amber-500
  warningLight: '#fef3c7',    // amber-100
  info: '#0ea5e9',            // sky-500
  infoLight: '#e0f2fe',       // sky-100
  
  // Gradient colors
  gradientStart: '#4f46e5',   // indigo-600
  gradientEnd: '#2563eb',     // blue-600
  
  // Chat specific
  userBubble: '#2563eb',      // blue-600
  assistantBubble: '#ffffff',
  assistantBubbleBorder: '#e2e8f0',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,
} as const;

export const fontSizes = {
  xs: 11,
  sm: 13,
  base: 15,
  md: 16,
  lg: 18,
  xl: 20,
  xxl: 24,
  xxxl: 28,
} as const;

export const fontWeights = {
  normal: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
};

export const lineHeights = {
  tight: 1.25,
  normal: 1.5,
  relaxed: 1.625,
};

export const typography = {
  ...fontSizes,
  ...fontWeights,
};

export const shadows = {
  none: {
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  xl: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
};

export const hitSlop = {
  small: { top: 8, bottom: 8, left: 8, right: 8 },
  medium: { top: 12, bottom: 12, left: 12, right: 12 },
  large: { top: 16, bottom: 16, left: 16, right: 16 },
};

export const iconSizes = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 28,
  xxl: 32,
};

export const avatarSizes = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 48,
  xl: 56,
  xxl: 64,
};

export const isIOS = Platform.OS === 'ios';
export const isAndroid = Platform.OS === 'android';
