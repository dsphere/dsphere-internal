import { StyleSheet } from 'react-native';
import { colors, spacing, radii, typography, shadows, isIOS, lineHeights, fontWeights } from './index';

export const commonStyles = StyleSheet.create({
  // Layout
  flex1: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
  },
  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  // Backgrounds
  backgroundPrimary: {
    backgroundColor: colors.background,
  },
  backgroundSurface: {
    backgroundColor: colors.surface,
  },
  
  // Cards
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    ...shadows.md,
  },
  cardBordered: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  
  // Typography
  textTitle: {
    fontSize: typography.xxl,
    fontWeight: typography.bold,
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  textHeading: {
    fontSize: typography.lg,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  textSubheading: {
    fontSize: typography.md,
    fontWeight: typography.medium,
    color: colors.textPrimary,
  },
  textBody: {
    fontSize: typography.base,
    fontWeight: fontWeights.normal,
    color: colors.textPrimary,
    lineHeight: typography.base * lineHeights.normal,
  },
  textSecondary: {
    fontSize: typography.sm,
    fontWeight: fontWeights.normal,
    color: colors.textSecondary,
  },
  textMuted: {
    fontSize: typography.xs,
    fontWeight: fontWeights.normal,
    color: colors.textMuted,
  },
  textCaption: {
    fontSize: typography.xs,
    fontWeight: typography.medium,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  
  // Inputs
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: typography.base,
    color: colors.textPrimary,
  },
  inputFocused: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  
  // Buttons
  buttonPrimary: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexDirection: 'row' as const,
    gap: spacing.sm,
    ...shadows.sm,
  },
  buttonPrimaryText: {
    color: colors.textInverse,
    fontSize: typography.base,
    fontWeight: typography.semibold,
  },
  buttonSecondary: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexDirection: 'row' as const,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttonSecondaryText: {
    color: colors.textPrimary,
    fontSize: typography.base,
    fontWeight: typography.semibold,
  },
  buttonGhost: {
    backgroundColor: 'transparent',
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  buttonGhostText: {
    color: colors.primary,
    fontSize: typography.base,
    fontWeight: typography.medium,
  },
  
  // Badges
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    alignSelf: 'flex-start' as const,
  },
  badgeSuccess: {
    backgroundColor: colors.successLight,
  },
  badgeSuccessText: {
    color: colors.success,
    fontSize: typography.xs,
    fontWeight: typography.semibold,
  },
  badgeError: {
    backgroundColor: colors.errorLight,
  },
  badgeErrorText: {
    color: colors.error,
    fontSize: typography.xs,
    fontWeight: typography.semibold,
  },
  badgeWarning: {
    backgroundColor: colors.warningLight,
  },
  badgeWarningText: {
    color: colors.warning,
    fontSize: typography.xs,
    fontWeight: typography.semibold,
  },
  badgeInfo: {
    backgroundColor: colors.infoLight,
  },
  badgeInfoText: {
    color: colors.info,
    fontSize: typography.xs,
    fontWeight: typography.semibold,
  },
  badgeDefault: {
    backgroundColor: colors.surfaceHover,
  },
  badgeDefaultText: {
    color: colors.textSecondary,
    fontSize: typography.xs,
    fontWeight: typography.semibold,
  },
  
  // Dividers
  divider: {
    height: 1,
    backgroundColor: colors.borderLight,
  },
  dividerVertical: {
    width: 1,
    backgroundColor: colors.borderLight,
  },
  
  // Icons containers
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.primaryLight,
  },
  iconContainerSmall: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: colors.primaryLight,
  },
  
  // Avatar
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  avatarText: {
    color: colors.textInverse,
    fontSize: typography.md,
    fontWeight: typography.semibold,
  },
  
  // List items
  listItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    gap: spacing.md,
  },
  listItemPressed: {
    backgroundColor: colors.surfaceHover,
  },
  listItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  
  // Safe area padding
  safeAreaTop: {
    paddingTop: isIOS ? 50 : 24,
  },
  safeAreaBottom: {
    paddingBottom: isIOS ? 34 : 24,
  },
});

export const getStatusBadgeStyle = (status: string) => {
  const statusLower = status.toLowerCase();
  
  if (statusLower.includes('active') || statusLower.includes('success') || statusLower.includes('complete')) {
    return {
      container: commonStyles.badgeSuccess,
      text: commonStyles.badgeSuccessText,
    };
  }
  if (statusLower.includes('error') || statusLower.includes('fail') || statusLower.includes('reject')) {
    return {
      container: commonStyles.badgeError,
      text: commonStyles.badgeErrorText,
    };
  }
  if (statusLower.includes('pending') || statusLower.includes('warn') || statusLower.includes('review')) {
    return {
      container: commonStyles.badgeWarning,
      text: commonStyles.badgeWarningText,
    };
  }
  if (statusLower.includes('prospect') || statusLower.includes('new') || statusLower.includes('info')) {
    return {
      container: commonStyles.badgeInfo,
      text: commonStyles.badgeInfoText,
    };
  }
  
  return {
    container: commonStyles.badgeDefault,
    text: commonStyles.badgeDefaultText,
  };
};
