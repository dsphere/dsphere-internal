import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, radii, typography } from '../theme';
import { BrainIcon } from '../theme/icons';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: Date;
  isStreaming?: boolean;
}

interface MessageBubbleProps {
  message: ChatMessage;
  isConsecutive?: boolean;
}

export function MessageBubble({ message, isConsecutive = false }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const isAssistant = message.role === 'assistant';
  
  if (message.role === 'system') {
    return (
      <View style={styles.systemContainer}>
        <Text style={styles.systemText}>{message.content}</Text>
      </View>
    );
  }

  return (
    <View style={[
      styles.container,
      isUser ? styles.containerUser : styles.containerAssistant,
      isConsecutive && styles.containerConsecutive,
    ]}>
      {/* Avatar for assistant */}
      {isAssistant && !isConsecutive && (
        <View style={styles.avatarContainer}>
          <View style={styles.avatar}>
            <BrainIcon size={16} color={colors.primary} />
          </View>
        </View>
      )}
      {isAssistant && isConsecutive && <View style={styles.avatarPlaceholder} />}
      
      {/* Message Bubble */}
      <View style={[
        styles.bubble,
        isUser ? styles.bubbleUser : styles.bubbleAssistant,
        !isConsecutive && (isUser ? styles.bubbleUserTail : styles.bubbleAssistantTail),
      ]}>
        <Text style={[styles.messageText, isUser && styles.messageTextUser]}>
          {message.content}
        </Text>
        {message.isStreaming && (
          <View style={styles.streamingIndicator}>
            <View style={[styles.streamingDot, styles.streamingDot1]} />
            <View style={[styles.streamingDot, styles.streamingDot2]} />
            <View style={[styles.streamingDot, styles.streamingDot3]} />
          </View>
        )}
      </View>
    </View>
  );
}

export function TypingIndicator() {
  return (
    <View style={[styles.container, styles.containerAssistant]}>
      <View style={styles.avatarContainer}>
        <View style={styles.avatar}>
          <BrainIcon size={16} color={colors.primary} />
        </View>
      </View>
      <View style={[styles.bubble, styles.bubbleAssistant, styles.bubbleAssistantTail, styles.typingBubble]}>
        <View style={styles.typingIndicator}>
          <View style={[styles.typingDot, styles.typingDot1]} />
          <View style={[styles.typingDot, styles.typingDot2]} />
          <View style={[styles.typingDot, styles.typingDot3]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  containerUser: {
    justifyContent: 'flex-end',
  },
  containerAssistant: {
    justifyContent: 'flex-start',
  },
  containerConsecutive: {
    marginTop: -spacing.xs,
  },
  
  avatarContainer: {
    marginRight: spacing.sm,
    alignSelf: 'flex-end',
    marginBottom: spacing.xs,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPlaceholder: {
    width: 28,
    marginRight: spacing.sm,
  },
  
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.xl,
  },
  bubbleUser: {
    backgroundColor: colors.userBubble,
    borderBottomRightRadius: radii.sm,
  },
  bubbleAssistant: {
    backgroundColor: colors.assistantBubble,
    borderWidth: 1,
    borderColor: colors.assistantBubbleBorder,
    borderBottomLeftRadius: radii.sm,
  },
  bubbleUserTail: {
    borderBottomRightRadius: radii.sm,
  },
  bubbleAssistantTail: {
    borderBottomLeftRadius: radii.sm,
  },
  
  messageText: {
    fontSize: typography.base,
    lineHeight: typography.base * 1.5,
    color: colors.textPrimary,
  },
  messageTextUser: {
    color: colors.textInverse,
  },
  
  // System message
  systemContainer: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  systemText: {
    fontSize: typography.sm,
    color: colors.textMuted,
    textAlign: 'center',
  },
  
  // Streaming indicator
  streamingIndicator: {
    flexDirection: 'row',
    gap: 4,
    marginTop: spacing.xs,
  },
  streamingDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.textMuted,
  },
  streamingDot1: {
    opacity: 0.4,
  },
  streamingDot2: {
    opacity: 0.6,
  },
  streamingDot3: {
    opacity: 0.8,
  },
  
  // Typing indicator
  typingBubble: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  typingIndicator: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  typingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.textMuted,
  },
  typingDot1: {
    opacity: 0.4,
  },
  typingDot2: {
    opacity: 0.6,
  },
  typingDot3: {
    opacity: 0.8,
  },
});
