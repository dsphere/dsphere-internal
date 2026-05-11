import React from 'react';
import {
  Animated,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { colors, spacing, radii, typography, shadows, isIOS } from '../theme';
import { CloseIcon, PlusIcon, BrainIcon } from '../theme/icons';
import type { AiSessionItem } from '../types';

interface SessionDrawerProps {
  visible: boolean;
  sessions: AiSessionItem[];
  selectedSessionId: string;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onClose: () => void;
}

const formatDate = (dateStr?: string) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const getSessionPreview = (sessionId: string) => {
  if (sessionId.startsWith('mobile-')) {
    return 'New conversation';
  }
  return sessionId.length > 20 ? sessionId.slice(0, 20) + '...' : sessionId;
};

export function SessionDrawer({
  visible,
  sessions,
  selectedSessionId,
  onSelectSession,
  onNewSession,
  onClose,
}: SessionDrawerProps) {
  const renderSessionItem = ({ item }: { item: AiSessionItem }) => {
    const isSelected = item.session_id === selectedSessionId;
    
    return (
      <Pressable
        style={[styles.sessionItem, isSelected && styles.sessionItemSelected]}
        onPress={() => {
          onSelectSession(item.session_id);
          onClose();
        }}
      >
        <View style={[styles.sessionIcon, isSelected && styles.sessionIconSelected]}>
          <BrainIcon size={16} color={isSelected ? colors.primary : colors.textMuted} />
        </View>
        <View style={styles.sessionInfo}>
          <Text
            style={[styles.sessionTitle, isSelected && styles.sessionTitleSelected]}
            numberOfLines={1}
          >
            {getSessionPreview(item.session_id)}
          </Text>
          <Text style={styles.sessionMeta}>
            {item.message_count ?? 0} messages · {formatDate(item.updated_at || item.created_at)}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <CloseIcon size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Chat History</Text>
          <TouchableOpacity
            style={styles.newChatButton}
            onPress={() => {
              onNewSession();
              onClose();
            }}
          >
            <PlusIcon size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>
        
        {/* Sessions List */}
        <FlatList
          data={sessions}
          keyExtractor={(item) => item.session_id}
          renderItem={renderSessionItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <BrainIcon size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>No conversations yet</Text>
              <Text style={styles.emptySubtitle}>Start a new chat to begin</Text>
              <TouchableOpacity
                style={styles.emptyButton}
                onPress={() => {
                  onNewSession();
                  onClose();
                }}
              >
                <PlusIcon size={18} color={colors.textInverse} />
                <Text style={styles.emptyButtonText}>New Chat</Text>
              </TouchableOpacity>
            </View>
          }
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: typography.lg,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  newChatButton: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  listContent: {
    padding: spacing.md,
    paddingBottom: isIOS ? spacing.xxxl : spacing.xl,
  },
  sessionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    gap: spacing.md,
  },
  sessionItemSelected: {
    backgroundColor: colors.primaryLight,
  },
  sessionIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionIconSelected: {
    backgroundColor: colors.surface,
  },
  sessionInfo: {
    flex: 1,
    gap: 2,
  },
  sessionTitle: {
    fontSize: typography.base,
    fontWeight: typography.medium,
    color: colors.textPrimary,
  },
  sessionTitleSelected: {
    color: colors.primary,
    fontWeight: typography.semibold,
  },
  sessionMeta: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl * 2,
    gap: spacing.md,
  },
  emptyTitle: {
    fontSize: typography.lg,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: typography.base,
    color: colors.textSecondary,
  },
  emptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.full,
    marginTop: spacing.md,
    ...shadows.sm,
  },
  emptyButtonText: {
    fontSize: typography.base,
    fontWeight: typography.semibold,
    color: colors.textInverse,
  },
});
