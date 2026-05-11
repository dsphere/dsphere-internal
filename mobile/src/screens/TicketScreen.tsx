import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { mobileModuleApi } from '../lib/api';
import { colors, spacing, radii, typography, shadows } from '../theme';
import { getStatusBadgeStyle } from '../theme/styles';
import { TicketIcon, ChevronRightIcon, CloseIcon, PlusIcon, SearchIcon, RefreshIcon } from '../theme/icons';
import type { TicketItem } from '../types';

type RunWithAccessToken = <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;

type Props = {
  runWithAccessToken: RunWithAccessToken;
};

const DEFAULT_NEW_TICKET = {
  customerId: '',
  title: '',
  description: '',
  status: 'Open',
  priority: 'Medium'
};

const getPriorityColor = (priority?: string) => {
  const p = priority?.toLowerCase() || '';
  if (p.includes('high') || p.includes('urgent') || p.includes('critical')) {
    return { bg: colors.errorLight, text: colors.error };
  }
  if (p.includes('medium') || p.includes('normal')) {
    return { bg: colors.warningLight, text: colors.warning };
  }
  if (p.includes('low')) {
    return { bg: colors.successLight, text: colors.success };
  }
  return { bg: colors.surfaceHover, text: colors.textSecondary };
};

export function TicketScreen({ runWithAccessToken }: Props) {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<TicketItem | null>(null);
  const [newTicket, setNewTicket] = useState(DEFAULT_NEW_TICKET);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedTicket, setEditedTicket] = useState<TicketItem | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const items = await runWithAccessToken((token) => mobileModuleApi.getTickets(token));
      setTickets(items);
    } catch (e: any) {
      setError(e?.message || 'Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [runWithAccessToken]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const filteredTickets = useMemo(() => {
    if (!searchQuery.trim()) return tickets;
    const query = searchQuery.toLowerCase();
    return tickets.filter(
      (t) =>
        t.title.toLowerCase().includes(query) ||
        t.description?.toLowerCase().includes(query) ||
        t.status?.toLowerCase().includes(query) ||
        String(t.id).includes(query)
    );
  }, [tickets, searchQuery]);

  const onSelectTicket = async (ticket: TicketItem) => {
    setLoading(true);
    setError('');
    try {
      const detail = await runWithAccessToken((token) => mobileModuleApi.getTicketById(token, ticket.id));
      setSelectedTicket(detail);
      setEditedTicket(detail);
      setShowDetailModal(true);
      setIsEditing(false);
    } catch (e: any) {
      setError(e?.message || 'Failed to load ticket detail');
    } finally {
      setLoading(false);
    }
  };

  const onCreateTicket = async () => {
    if (!newTicket.customerId.trim() || !newTicket.title.trim()) {
      setError('Customer ID and title are required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await runWithAccessToken((token) =>
        mobileModuleApi.createTicket(token, {
          customerId: newTicket.customerId.trim(),
          title: newTicket.title.trim(),
          description: newTicket.description.trim(),
          status: newTicket.status,
          priority: newTicket.priority
        })
      );
      setNewTicket(DEFAULT_NEW_TICKET);
      setShowCreateModal(false);
      await loadTickets();
    } catch (e: any) {
      setError(e?.message || 'Failed to create ticket');
    } finally {
      setLoading(false);
    }
  };

  const onUpdateTicket = async () => {
    if (!editedTicket?.id) return;
    if (!editedTicket.customerId || !editedTicket.title.trim()) {
      setError('Customer ID and title are required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const updated = await runWithAccessToken((token) =>
        mobileModuleApi.updateTicket(token, editedTicket.id, {
          customerId: editedTicket.customerId,
          title: editedTicket.title,
          description: editedTicket.description || '',
          status: editedTicket.status,
          priority: editedTicket.priority
        })
      );
      setSelectedTicket(updated);
      setEditedTicket(updated);
      setIsEditing(false);
      await loadTickets();
    } catch (e: any) {
      setError(e?.message || 'Failed to update ticket');
    } finally {
      setLoading(false);
    }
  };

  const renderTicketItem = ({ item }: { item: TicketItem }) => {
    const statusStyle = getStatusBadgeStyle(item.status || 'default');
    const priorityColor = getPriorityColor(item.priority);
    
    return (
      <Pressable
        style={({ pressed }) => [
          styles.ticketCard,
          pressed && styles.ticketCardPressed,
        ]}
        onPress={() => onSelectTicket(item)}
      >
        <View style={styles.ticketIconContainer}>
          <TicketIcon size={20} color={colors.accent} />
        </View>
        <View style={styles.ticketInfo}>
          <Text style={styles.ticketTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <View style={styles.ticketMeta}>
            {item.status && (
              <View style={[styles.badge, statusStyle.container]}>
                <Text style={statusStyle.text}>{item.status}</Text>
              </View>
            )}
            {item.priority && (
              <View style={[styles.badge, { backgroundColor: priorityColor.bg }]}>
                <Text style={[styles.badgeText, { color: priorityColor.text }]}>
                  {item.priority}
                </Text>
              </View>
            )}
            <Text style={styles.ticketId}>#{item.id}</Text>
          </View>
        </View>
        <ChevronRightIcon size={20} color={colors.textMuted} />
      </Pressable>
    );
  };

  const renderDetailModal = () => {
    const ticket = isEditing ? editedTicket : selectedTicket;
    if (!ticket) return null;

    return (
      <Modal
        visible={showDetailModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowDetailModal(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => {
                setShowDetailModal(false);
                setIsEditing(false);
              }}
            >
              <CloseIcon size={24} color={colors.textPrimary} />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Ticket #{ticket.id}</Text>
            <TouchableOpacity
              style={styles.modalActionButton}
              onPress={() => {
                if (isEditing) {
                  onUpdateTicket();
                } else {
                  setIsEditing(true);
                }
              }}
            >
              <Text style={styles.modalActionText}>
                {isEditing ? 'Save' : 'Edit'}
              </Text>
            </TouchableOpacity>
          </View>
          
          <KeyboardAvoidingView
            style={styles.flex1}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <ScrollView style={styles.modalContent} contentContainerStyle={styles.modalContentInner}>
              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Title *</Text>
                <TextInput
                  style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                  value={ticket.title}
                  onChangeText={(value) =>
                    setEditedTicket((prev) => prev ? { ...prev, title: value } : prev)
                  }
                  editable={isEditing}
                  placeholder="Enter ticket title"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              
              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Description</Text>
                <TextInput
                  style={[styles.formInput, styles.formInputMultiline, !isEditing && styles.formInputDisabled]}
                  value={ticket.description || ''}
                  onChangeText={(value) =>
                    setEditedTicket((prev) => prev ? { ...prev, description: value } : prev)
                  }
                  editable={isEditing}
                  placeholder="Enter description"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  textAlignVertical="top"
                />
              </View>
              
              <View style={styles.formRow}>
                <View style={[styles.formSection, styles.formHalf]}>
                  <Text style={styles.formLabel}>Status</Text>
                  <TextInput
                    style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                    value={ticket.status || ''}
                    onChangeText={(value) =>
                      setEditedTicket((prev) => prev ? { ...prev, status: value } : prev)
                    }
                    editable={isEditing}
                    placeholder="Status"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
                <View style={[styles.formSection, styles.formHalf]}>
                  <Text style={styles.formLabel}>Priority</Text>
                  <TextInput
                    style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                    value={ticket.priority || ''}
                    onChangeText={(value) =>
                      setEditedTicket((prev) => prev ? { ...prev, priority: value } : prev)
                    }
                    editable={isEditing}
                    placeholder="Priority"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
              </View>
              
              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Customer ID *</Text>
                <TextInput
                  style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                  value={String(ticket.customerId || '')}
                  onChangeText={(value) =>
                    setEditedTicket((prev) => prev ? { ...prev, customerId: value } : prev)
                  }
                  editable={isEditing}
                  placeholder="Customer ID"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              
              {isEditing && (
                <TouchableOpacity
                  style={styles.cancelEditButton}
                  onPress={() => {
                    setIsEditing(false);
                    setEditedTicket(selectedTicket);
                  }}
                >
                  <Text style={styles.cancelEditText}>Cancel Editing</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    );
  };

  const renderCreateModal = () => (
    <Modal
      visible={showCreateModal}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setShowCreateModal(false)}
    >
      <View style={styles.modalContainer}>
        <View style={styles.modalHeader}>
          <TouchableOpacity
            style={styles.modalCloseButton}
            onPress={() => setShowCreateModal(false)}
          >
            <CloseIcon size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.modalTitle}>New Ticket</Text>
          <TouchableOpacity
            style={[styles.modalActionButton, (!newTicket.customerId.trim() || !newTicket.title.trim()) && styles.modalActionDisabled]}
            onPress={onCreateTicket}
            disabled={!newTicket.customerId.trim() || !newTicket.title.trim()}
          >
            <Text style={[styles.modalActionText, (!newTicket.customerId.trim() || !newTicket.title.trim()) && styles.modalActionTextDisabled]}>
              Create
            </Text>
          </TouchableOpacity>
        </View>
        
        <KeyboardAvoidingView
          style={styles.flex1}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView style={styles.modalContent} contentContainerStyle={styles.modalContentInner}>
            <View style={styles.formSection}>
              <Text style={styles.formLabel}>Customer ID *</Text>
              <TextInput
                style={styles.formInput}
                value={newTicket.customerId}
                onChangeText={(value) => setNewTicket((prev) => ({ ...prev, customerId: value }))}
                placeholder="Enter customer ID"
                placeholderTextColor={colors.textMuted}
                autoFocus
              />
            </View>
            
            <View style={styles.formSection}>
              <Text style={styles.formLabel}>Title *</Text>
              <TextInput
                style={styles.formInput}
                value={newTicket.title}
                onChangeText={(value) => setNewTicket((prev) => ({ ...prev, title: value }))}
                placeholder="Enter ticket title"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            
            <View style={styles.formSection}>
              <Text style={styles.formLabel}>Description</Text>
              <TextInput
                style={[styles.formInput, styles.formInputMultiline]}
                value={newTicket.description}
                onChangeText={(value) => setNewTicket((prev) => ({ ...prev, description: value }))}
                placeholder="Enter description"
                placeholderTextColor={colors.textMuted}
                multiline
                textAlignVertical="top"
              />
            </View>
            
            <View style={styles.formRow}>
              <View style={[styles.formSection, styles.formHalf]}>
                <Text style={styles.formLabel}>Status</Text>
                <TextInput
                  style={styles.formInput}
                  value={newTicket.status}
                  onChangeText={(value) => setNewTicket((prev) => ({ ...prev, status: value }))}
                  placeholder="Status"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              <View style={[styles.formSection, styles.formHalf]}>
                <Text style={styles.formLabel}>Priority</Text>
                <TextInput
                  style={styles.formInput}
                  value={newTicket.priority}
                  onChangeText={(value) => setNewTicket((prev) => ({ ...prev, priority: value }))}
                  placeholder="Priority"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );

  return (
    <View style={styles.container}>
      {/* Page Header */}
      <View style={styles.pageHeader}>
        <View style={styles.pageHeaderLeft}>
          <View style={styles.pageIconContainer}>
            <TicketIcon size={24} color={colors.accent} />
          </View>
          <View>
            <Text style={styles.pageTitle}>Tickets</Text>
            <Text style={styles.pageSubtitle}>
              {tickets.length} ticket{tickets.length !== 1 ? 's' : ''}
            </Text>
          </View>
        </View>
        <TouchableOpacity style={styles.refreshButton} onPress={loadTickets}>
          <RefreshIcon size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
      
      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <View style={styles.searchInputWrapper}>
          <SearchIcon size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search tickets..."
            placeholderTextColor={colors.textMuted}
          />
        </View>
      </View>
      
      {/* Error Display */}
      {error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      
      {/* Ticket List */}
      {loading && tickets.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading tickets...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredTickets}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderTicketItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <TicketIcon size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>No tickets found</Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery ? 'Try a different search term' : 'Create your first ticket'}
              </Text>
            </View>
          }
        />
      )}
      
      {/* Floating Action Button */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => setShowCreateModal(true)}
        activeOpacity={0.8}
      >
        <PlusIcon size={28} color={colors.textInverse} />
      </TouchableOpacity>
      
      {renderDetailModal()}
      {renderCreateModal()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex1: {
    flex: 1,
  },
  
  // Page Header
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  pageHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  pageIconContainer: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: {
    fontSize: typography.xl,
    fontWeight: typography.bold,
    color: colors.textPrimary,
  },
  pageSubtitle: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    marginTop: 2,
  },
  refreshButton: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  // Search
  searchContainer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
  },
  searchInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.md,
    fontSize: typography.base,
    color: colors.textPrimary,
  },
  
  // List
  listContent: {
    padding: spacing.lg,
    paddingBottom: 100,
    gap: spacing.md,
  },
  ticketCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.sm,
  },
  ticketCardPressed: {
    backgroundColor: colors.surfaceHover,
  },
  ticketIconContainer: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  ticketTitle: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  ticketMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  badgeText: {
    fontSize: typography.xs,
    fontWeight: typography.semibold,
  },
  ticketId: {
    fontSize: typography.sm,
    color: colors.textMuted,
  },
  
  // Loading & Empty States
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  loadingText: {
    fontSize: typography.base,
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
  
  // Error
  errorContainer: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    backgroundColor: colors.errorLight,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  errorText: {
    fontSize: typography.sm,
    color: colors.error,
  },
  
  // FAB
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: radii.full,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.lg,
  },
  
  // Modal
  modalContainer: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  modalCloseButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: typography.lg,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  modalActionButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  modalActionDisabled: {
    opacity: 0.5,
  },
  modalActionText: {
    fontSize: typography.base,
    fontWeight: typography.semibold,
    color: colors.primary,
  },
  modalActionTextDisabled: {
    color: colors.textMuted,
  },
  modalContent: {
    flex: 1,
  },
  modalContentInner: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  
  // Form
  formSection: {
    gap: spacing.sm,
  },
  formRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  formHalf: {
    flex: 1,
  },
  formLabel: {
    fontSize: typography.sm,
    fontWeight: typography.medium,
    color: colors.textSecondary,
  },
  formInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: typography.base,
    color: colors.textPrimary,
  },
  formInputDisabled: {
    backgroundColor: colors.surfaceHover,
    color: colors.textSecondary,
  },
  formInputMultiline: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  cancelEditButton: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    marginTop: spacing.md,
  },
  cancelEditText: {
    fontSize: typography.base,
    color: colors.error,
    fontWeight: typography.medium,
  },
});
