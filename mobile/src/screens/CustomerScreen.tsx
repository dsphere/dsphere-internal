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
import { commonStyles, getStatusBadgeStyle } from '../theme/styles';
import { BuildingIcon, ChevronRightIcon, CloseIcon, PlusIcon, SearchIcon, RefreshIcon } from '../theme/icons';
import type { CustomerItem } from '../types';

type RunWithAccessToken = <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;

type Props = {
  runWithAccessToken: RunWithAccessToken;
};

const DEFAULT_NEW_CUSTOMER = {
  companyName: '',
  shortName: '',
  status: 'Prospect',
  industry: '',
  city: ''
};

const getCompanyInitials = (name: string) => {
  if (!name) return '?';
  const words = name.split(' ').filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
};

export function CustomerScreen({ runWithAccessToken }: Props) {
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerItem | null>(null);
  const [newCustomer, setNewCustomer] = useState(DEFAULT_NEW_CUSTOMER);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedCustomer, setEditedCustomer] = useState<CustomerItem | null>(null);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await runWithAccessToken((token) => mobileModuleApi.getCustomers(token));
      setCustomers(rows);
    } catch (e: any) {
      setError(e?.message || 'Failed to load customers');
    } finally {
      setLoading(false);
    }
  }, [runWithAccessToken]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const filteredCustomers = useMemo(() => {
    if (!searchQuery.trim()) return customers;
    const query = searchQuery.toLowerCase();
    return customers.filter(
      (c) =>
        c.companyName.toLowerCase().includes(query) ||
        c.shortName?.toLowerCase().includes(query) ||
        c.city?.toLowerCase().includes(query) ||
        c.industry?.toLowerCase().includes(query)
    );
  }, [customers, searchQuery]);

  const onSelectCustomer = async (customer: CustomerItem) => {
    setLoading(true);
    setError('');
    try {
      const detail = await runWithAccessToken((token) => mobileModuleApi.getCustomerById(token, customer.id));
      setSelectedCustomer(detail);
      setEditedCustomer(detail);
      setShowDetailModal(true);
      setIsEditing(false);
    } catch (e: any) {
      setError(e?.message || 'Failed to load customer detail');
    } finally {
      setLoading(false);
    }
  };

  const onCreateCustomer = async () => {
    if (!newCustomer.companyName.trim()) {
      setError('Company name is required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await runWithAccessToken((token) =>
        mobileModuleApi.createCustomer(token, {
          companyName: newCustomer.companyName.trim(),
          shortName: newCustomer.shortName.trim(),
          status: newCustomer.status,
          industry: newCustomer.industry.trim(),
          city: newCustomer.city.trim()
        })
      );
      setNewCustomer(DEFAULT_NEW_CUSTOMER);
      setShowCreateModal(false);
      await loadCustomers();
    } catch (e: any) {
      setError(e?.message || 'Failed to create customer');
    } finally {
      setLoading(false);
    }
  };

  const onUpdateCustomer = async () => {
    if (!editedCustomer?.id) return;
    if (!editedCustomer.companyName.trim()) {
      setError('Company name cannot be empty');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const updated = await runWithAccessToken((token) =>
        mobileModuleApi.updateCustomer(token, editedCustomer.id, {
          companyName: editedCustomer.companyName,
          shortName: editedCustomer.shortName || '',
          status: editedCustomer.status || '',
          industry: editedCustomer.industry || '',
          city: editedCustomer.city || ''
        })
      );
      setSelectedCustomer(updated);
      setEditedCustomer(updated);
      setIsEditing(false);
      await loadCustomers();
    } catch (e: any) {
      setError(e?.message || 'Failed to update customer');
    } finally {
      setLoading(false);
    }
  };

  const renderCustomerItem = ({ item }: { item: CustomerItem }) => {
    const badgeStyle = getStatusBadgeStyle(item.status || 'default');
    
    return (
      <Pressable
        style={({ pressed }) => [
          styles.customerCard,
          pressed && styles.customerCardPressed,
        ]}
        onPress={() => onSelectCustomer(item)}
      >
        <View style={styles.customerAvatar}>
          <Text style={styles.customerAvatarText}>{getCompanyInitials(item.companyName)}</Text>
        </View>
        <View style={styles.customerInfo}>
          <Text style={styles.customerName} numberOfLines={1}>
            {item.companyName}
          </Text>
          <View style={styles.customerMeta}>
            {item.status && (
              <View style={[styles.statusBadge, badgeStyle.container]}>
                <Text style={badgeStyle.text}>{item.status}</Text>
              </View>
            )}
            <Text style={styles.customerMetaText} numberOfLines={1}>
              {[item.industry, item.city].filter(Boolean).join(' · ') || 'No details'}
            </Text>
          </View>
        </View>
        <ChevronRightIcon size={20} color={colors.textMuted} />
      </Pressable>
    );
  };

  const renderDetailModal = () => {
    const customer = isEditing ? editedCustomer : selectedCustomer;
    if (!customer) return null;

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
            <Text style={styles.modalTitle}>Customer Details</Text>
            <TouchableOpacity
              style={styles.modalActionButton}
              onPress={() => {
                if (isEditing) {
                  onUpdateCustomer();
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
              <View style={styles.detailAvatarSection}>
                <View style={styles.detailAvatar}>
                  <Text style={styles.detailAvatarText}>
                    {getCompanyInitials(customer.companyName)}
                  </Text>
                </View>
                {!isEditing && (
                  <Text style={styles.detailCompanyName}>{customer.companyName}</Text>
                )}
              </View>
              
              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Company Name</Text>
                <TextInput
                  style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                  value={customer.companyName}
                  onChangeText={(value) =>
                    setEditedCustomer((prev) => prev ? { ...prev, companyName: value } : prev)
                  }
                  editable={isEditing}
                  placeholder="Enter company name"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              
              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Short Name</Text>
                <TextInput
                  style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                  value={customer.shortName || ''}
                  onChangeText={(value) =>
                    setEditedCustomer((prev) => prev ? { ...prev, shortName: value } : prev)
                  }
                  editable={isEditing}
                  placeholder="Enter short name"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              
              <View style={styles.formRow}>
                <View style={[styles.formSection, styles.formHalf]}>
                  <Text style={styles.formLabel}>Status</Text>
                  <TextInput
                    style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                    value={customer.status || ''}
                    onChangeText={(value) =>
                      setEditedCustomer((prev) => prev ? { ...prev, status: value } : prev)
                    }
                    editable={isEditing}
                    placeholder="Status"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
                <View style={[styles.formSection, styles.formHalf]}>
                  <Text style={styles.formLabel}>City</Text>
                  <TextInput
                    style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                    value={customer.city || ''}
                    onChangeText={(value) =>
                      setEditedCustomer((prev) => prev ? { ...prev, city: value } : prev)
                    }
                    editable={isEditing}
                    placeholder="City"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
              </View>
              
              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Industry</Text>
                <TextInput
                  style={[styles.formInput, !isEditing && styles.formInputDisabled]}
                  value={customer.industry || ''}
                  onChangeText={(value) =>
                    setEditedCustomer((prev) => prev ? { ...prev, industry: value } : prev)
                  }
                  editable={isEditing}
                  placeholder="Enter industry"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              
              {isEditing && (
                <TouchableOpacity
                  style={styles.cancelEditButton}
                  onPress={() => {
                    setIsEditing(false);
                    setEditedCustomer(selectedCustomer);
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
          <Text style={styles.modalTitle}>New Customer</Text>
          <TouchableOpacity
            style={[styles.modalActionButton, !newCustomer.companyName.trim() && styles.modalActionDisabled]}
            onPress={onCreateCustomer}
            disabled={!newCustomer.companyName.trim()}
          >
            <Text style={[styles.modalActionText, !newCustomer.companyName.trim() && styles.modalActionTextDisabled]}>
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
              <Text style={styles.formLabel}>Company Name *</Text>
              <TextInput
                style={styles.formInput}
                value={newCustomer.companyName}
                onChangeText={(value) => setNewCustomer((prev) => ({ ...prev, companyName: value }))}
                placeholder="Enter company name"
                placeholderTextColor={colors.textMuted}
                autoFocus
              />
            </View>
            
            <View style={styles.formSection}>
              <Text style={styles.formLabel}>Short Name</Text>
              <TextInput
                style={styles.formInput}
                value={newCustomer.shortName}
                onChangeText={(value) => setNewCustomer((prev) => ({ ...prev, shortName: value }))}
                placeholder="Enter short name"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            
            <View style={styles.formRow}>
              <View style={[styles.formSection, styles.formHalf]}>
                <Text style={styles.formLabel}>Status</Text>
                <TextInput
                  style={styles.formInput}
                  value={newCustomer.status}
                  onChangeText={(value) => setNewCustomer((prev) => ({ ...prev, status: value }))}
                  placeholder="Status"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              <View style={[styles.formSection, styles.formHalf]}>
                <Text style={styles.formLabel}>City</Text>
                <TextInput
                  style={styles.formInput}
                  value={newCustomer.city}
                  onChangeText={(value) => setNewCustomer((prev) => ({ ...prev, city: value }))}
                  placeholder="City"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            </View>
            
            <View style={styles.formSection}>
              <Text style={styles.formLabel}>Industry</Text>
              <TextInput
                style={styles.formInput}
                value={newCustomer.industry}
                onChangeText={(value) => setNewCustomer((prev) => ({ ...prev, industry: value }))}
                placeholder="Enter industry"
                placeholderTextColor={colors.textMuted}
              />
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
            <BuildingIcon size={24} color={colors.primary} />
          </View>
          <View>
            <Text style={styles.pageTitle}>Customers</Text>
            <Text style={styles.pageSubtitle}>
              {customers.length} customer{customers.length !== 1 ? 's' : ''}
            </Text>
          </View>
        </View>
        <TouchableOpacity style={styles.refreshButton} onPress={loadCustomers}>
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
            placeholder="Search customers..."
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
      
      {/* Customer List */}
      {loading && customers.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading customers...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredCustomers}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderCustomerItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <BuildingIcon size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>No customers found</Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery ? 'Try a different search term' : 'Add your first customer'}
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
    backgroundColor: colors.primaryLight,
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
  customerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.sm,
  },
  customerCardPressed: {
    backgroundColor: colors.surfaceHover,
  },
  customerAvatar: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerAvatarText: {
    fontSize: typography.md,
    fontWeight: typography.bold,
    color: colors.accent,
  },
  customerInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  customerName: {
    fontSize: typography.md,
    fontWeight: typography.semibold,
    color: colors.textPrimary,
  },
  customerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  statusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  customerMetaText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    flex: 1,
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
    backgroundColor: colors.primary,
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
  
  // Detail Modal Specific
  detailAvatarSection: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  detailAvatar: {
    width: 80,
    height: 80,
    borderRadius: radii.xl,
    backgroundColor: colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailAvatarText: {
    fontSize: typography.xxxl,
    fontWeight: typography.bold,
    color: colors.accent,
  },
  detailCompanyName: {
    fontSize: typography.xl,
    fontWeight: typography.bold,
    color: colors.textPrimary,
    textAlign: 'center',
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
