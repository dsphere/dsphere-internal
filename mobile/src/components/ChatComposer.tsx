import React, { useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { colors, spacing, radii, typography, shadows, isIOS } from '../theme';
import { PlusIcon, SendIcon, StopIcon } from '../theme/icons';

interface ChatComposerProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop?: () => void;
  onAttach?: () => void;
  isLoading?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

export function ChatComposer({
  value,
  onChangeText,
  onSend,
  onStop,
  onAttach,
  isLoading = false,
  disabled = false,
  placeholder = 'Message...',
}: ChatComposerProps) {
  const inputRef = useRef<TextInput>(null);
  const [inputHeight, setInputHeight] = useState(44);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  
  const canSend = value.trim().length > 0 && !disabled;
  const showStopButton = isLoading && onStop;
  
  const handleSend = () => {
    if (!canSend) return;
    
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 0.9,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }),
    ]).start();
    
    onSend();
    Keyboard.dismiss();
  };
  
  const handleStop = () => {
    if (onStop) onStop();
  };
  
  const handleContentSizeChange = (event: any) => {
    const height = Math.min(Math.max(44, event.nativeEvent.contentSize.height), 120);
    setInputHeight(height);
  };

  return (
    <View style={styles.container}>
      <View style={styles.composerRow}>
        {/* Attach Button */}
        {onAttach && (
          <Pressable
            style={styles.attachButton}
            onPress={onAttach}
            disabled={disabled || isLoading}
          >
            <View style={styles.attachIconWrapper}>
              <PlusIcon size={20} color={colors.textSecondary} />
            </View>
          </Pressable>
        )}
        
        {/* Input Field */}
        <View style={styles.inputWrapper}>
          <TextInput
            ref={inputRef}
            style={[styles.input, { height: Math.max(44, inputHeight) }]}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            multiline
            textAlignVertical="center"
            onContentSizeChange={handleContentSizeChange}
            editable={!disabled}
            returnKeyType="default"
          />
        </View>
        
        {/* Send/Stop Button */}
        <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
          {showStopButton ? (
            <Pressable
              style={[styles.sendButton, styles.stopButton]}
              onPress={handleStop}
            >
              <StopIcon size={18} color={colors.textInverse} />
            </Pressable>
          ) : (
            <Pressable
              style={[
                styles.sendButton,
                canSend ? styles.sendButtonActive : styles.sendButtonInactive,
              ]}
              onPress={handleSend}
              disabled={!canSend}
            >
              <SendIcon size={18} color={canSend ? colors.textInverse : colors.textMuted} />
            </Pressable>
          )}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: isIOS ? spacing.lg + 20 : spacing.md,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  attachButton: {
    marginBottom: spacing.xs,
  },
  attachIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrapper: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  input: {
    paddingHorizontal: spacing.lg,
    paddingVertical: Platform.OS === 'ios' ? spacing.md : spacing.sm,
    fontSize: typography.base,
    color: colors.textPrimary,
    maxHeight: 120,
    minHeight: 44,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  sendButtonActive: {
    backgroundColor: colors.primary,
    ...shadows.sm,
  },
  sendButtonInactive: {
    backgroundColor: colors.surfaceHover,
  },
  stopButton: {
    backgroundColor: colors.error,
  },
});
