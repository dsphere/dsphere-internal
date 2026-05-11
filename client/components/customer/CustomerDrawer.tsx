
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Customer, CustomerStatus, Contact, BankAccount } from '../../types';
import { Save, Building2, Users, Wallet, Edit2, Trash2 } from 'lucide-react';
import CustomerDrawerProfile from './CustomerDrawerProfile';
import CustomerDrawerContacts from './CustomerDrawerContacts';
import CustomerDrawerBankAccounts from './CustomerDrawerBankAccounts';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import StandardDrawer from '../uicontrols/StandardDrawer';
import {
  hasApiPermission,
  canDeleteCustomerRecord,
  canDeleteCustomerContact,
  canEditCustomerFollowingSalesField,
} from '../../utils/accessControl';

export type CustomerDrawerTab = 'PROFILE' | 'CONTACTS' | 'BANKING';

interface CustomerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (customer: Partial<Customer>) => void;
  onUpdate?: (customer: Customer) => void;
  onDelete?: (customerId: string) => void;
  initialCustomer?: Customer | null;
  initialEditMode?: boolean; // New prop to force edit mode on open
  isSaving?: boolean;
  initialTab?: CustomerDrawerTab;
  defaultValues?: Partial<Customer>;
  isAgencyView?: boolean; // Explicit flag for Agency context
  onNavigateToProjects?: () => void; // Callback to navigate to projects page
}

const CustomerDrawer: React.FC<CustomerDrawerProps> = ({
  isOpen,
  onClose,
  onSave,
  onUpdate,
  onDelete,
  initialCustomer,
  initialEditMode = false,
  isSaving,
  initialTab = 'PROFILE',
  defaultValues = {},
  isAgencyView = false,
  onNavigateToProjects
}) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const canEditCustomers = hasApiPermission(user, 'CUSTOMERS', 'EDIT');
  const canEditFollowingSalesField = canEditCustomerFollowingSalesField(user);
  const canReadCustomers = hasApiPermission(user, 'CUSTOMERS', 'READ');
  const canDeleteCustomerRecordPerm = canDeleteCustomerRecord(user);
  const canRemoveContactPerm = canDeleteCustomerContact(user);
  const [searchParams, setSearchParams] = useSearchParams();

  const urlTab = searchParams.get('drawerTab') as CustomerDrawerTab | null;
  const activeTab = urlTab || initialTab || 'PROFILE';

  const setActiveTab = (tab: CustomerDrawerTab) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('drawerTab', tab);
      return newParams;
    }, { replace: true });
  };

  const [isEditMode, setIsEditMode] = useState(false);
  const forcedReadOnly = Boolean(initialCustomer && !canEditCustomers);

  // Form State
  const [formData, setFormData] = useState<Partial<Customer>>({
    companyName: '',
    shortName: '',
    industry: '',
    status: CustomerStatus.Prospect,
    annualRevenue: 0,
    employeeCount: 0,
    phoneNumber: '',
    taxId: '',
    location: '',
    website: '',
    supplierPlatform: '',
    followingSalesMember: '',
    productLineId: null,
    tags: [],
    importBackground: '',
    agentLevel: 'Personal', // Default for new items
    ...defaultValues
  });
  const [tagInput, setTagInput] = useState('');

  // Local state for immediate UI updates
  const [localContacts, setLocalContacts] = useState<Contact[]>([]);
  const [localBankAccounts, setLocalBankAccounts] = useState<BankAccount[]>([]);

  // Track previous open state to detect fresh opens vs updates
  const prevIsOpen = useRef(isOpen);

  useEffect(() => {
    // Detect "Opening" event
    if (isOpen && !prevIsOpen.current) {
      if (initialCustomer) {
        setFormData({ ...initialCustomer });
        setTagInput(initialCustomer.tags?.join(', ') || '');
        setLocalContacts(initialCustomer.contacts || []);
        setLocalBankAccounts(initialCustomer.bankAccounts || []);
        // activeTab handled by derivation
        setIsEditMode(forcedReadOnly ? false : initialEditMode);
      } else {
        // Reset for "Add New"
        setFormData({
          companyName: '',
          shortName: '',
          industry: '',
          status: CustomerStatus.Prospect,
          annualRevenue: 0,
          employeeCount: 0,
          phoneNumber: '',
          taxId: '',
          location: '',
          website: '',
          supplierPlatform: '',
          followingSalesMember: '',
          productLineId: null,
          tags: [],
          importBackground: '',
          salesChannel: 'Direct Selling',
          type: 'Organization',
          partnershipStatus: 'Negotiating',
          agentLevel: 'Personal',
          ...defaultValues // Apply default values here (e.g. Agency Factor)
        });
        setTagInput('');
        setLocalContacts([]);
        setLocalBankAccounts([]);
        // activeTab handled by derivation
        setIsEditMode(forcedReadOnly ? false : true); // Default to edit for new
      }
    }
    // Detect "Switch Customer" while open (unlikely but possible in some UIs)
    else if (isOpen && initialCustomer && initialCustomer.id !== formData.id && formData.id) {
      setFormData({ ...initialCustomer });
      setTagInput(initialCustomer.tags?.join(', ') || '');
      setLocalContacts(initialCustomer.contacts || []);
      setLocalBankAccounts(initialCustomer.bankAccounts || []);
      setIsEditMode(forcedReadOnly ? false : initialEditMode);
    }

    prevIsOpen.current = isOpen;
  }, [initialCustomer, isOpen, initialTab, defaultValues, initialEditMode, forcedReadOnly]); // removed formData.id from deps to avoid loop, handled inside

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: (name === 'annualRevenue' || name === 'employeeCount') ? (parseFloat(value) || 0) : value
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tags = tagInput.split(',').map(t => t.trim()).filter(t => t.length > 0);
    const payload: Partial<Customer> = { ...formData, tags };
    if (!canEditFollowingSalesField) {
      delete payload.followingSalesMember;
    }
    onSave(payload);
  };

  const handleCancelEdit = () => {
    if (!initialCustomer) {
      onClose(); // Cancel creation
    } else {
      // Revert changes
      setFormData({ ...initialCustomer });
      setTagInput(initialCustomer.tags?.join(', ') || '');
      setIsEditMode(false);
    }
  };

  const handleAddContact = async (contact: Omit<Contact, 'id'>) => {
    if (!initialCustomer?.id) return;

    // Call API (Branch for Agency View)
    let newContact: Contact;
    if (isAgencyView) {
      newContact = await api.addAgencyContact(initialCustomer.id, contact);
    } else {
      newContact = await api.addContact(initialCustomer.id, contact);
    }

    // Update local state
    const updatedContacts = [...localContacts, newContact];
    setLocalContacts(updatedContacts);

    // Propagate update to parent to keep main list in sync without closing drawer
    if (onUpdate && initialCustomer) {
      onUpdate({
        ...initialCustomer,
        contacts: updatedContacts
      });
    }
  };

  const handleUpdateContact = async (contact: Contact) => {
    if (!initialCustomer?.id) return;

    if (isAgencyView) {
      await api.updateAgencyContact(contact);
    } else {
      await api.updateContact(contact);
    }

    const updatedContacts = localContacts.map(c => c.id === contact.id ? contact : c);
    setLocalContacts(updatedContacts);

    if (onUpdate && initialCustomer) {
      onUpdate({
        ...initialCustomer,
        contacts: updatedContacts
      });
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!initialCustomer?.id) return;

    if (isAgencyView) {
      await api.deleteAgencyContact(contactId);
    } else {
      await api.deleteContact(contactId);
    }

    const updatedContacts = localContacts.filter(c => c.id !== contactId);
    setLocalContacts(updatedContacts);

    if (onUpdate && initialCustomer) {
      onUpdate({
        ...initialCustomer,
        contacts: updatedContacts
      });
    }
  };

  const handleAddBankAccount = async (account: Omit<BankAccount, 'id'>) => {
    if (!initialCustomer?.id) return;

    // Call API (using the new method)
    const newAccount = await api.addBankAccount(initialCustomer.id, account);

    // Update local state
    const updatedAccounts = [...localBankAccounts, newAccount];
    setLocalBankAccounts(updatedAccounts);

    // Propagate update
    if (onUpdate && initialCustomer) {
      onUpdate({
        ...initialCustomer,
        bankAccounts: updatedAccounts
      });
    }
  };

  const handleUpdateBankAccount = async (account: BankAccount) => {
    if (!initialCustomer?.id) return;

    const updatedAccounts = localBankAccounts.map(a => a.id === account.id ? account : a);
    setLocalBankAccounts(updatedAccounts);

    if (onUpdate && initialCustomer) {
      onUpdate({
        ...initialCustomer,
        bankAccounts: updatedAccounts
      });
    }
  };

  const isNewCustomer = !initialCustomer;

  const drawerTitle = isNewCustomer
    ? (isAgencyView ? t('agency.add') : t('drawer.profile.title.add'))
    : String(formData.companyName || formData.agencyName || '');

  const drawerSubtitle = !isNewCustomer && initialCustomer?.id
    ? `ID: ${initialCustomer.id}`
    : undefined;

  const headerTabItems = isNewCustomer
    ? undefined
    : [
      {
        id: 'PROFILE',
        label: t('drawer.tab.profile'),
        icon: <Building2 size={16} />,
        isActive: activeTab === 'PROFILE',
        onClick: () => setActiveTab('PROFILE'),
      },
      {
        id: 'CONTACTS',
        label: t('drawer.tab.contacts'),
        icon: <Users size={16} />,
        badge: localContacts.length,
        isActive: activeTab === 'CONTACTS',
        onClick: () => setActiveTab('CONTACTS'),
      },
      ...(!isAgencyView && canReadCustomers
        ? [{
          id: 'BANKING',
          label: t('drawer.tab.banking'),
          icon: <Wallet size={16} />,
          badge: localBankAccounts.length,
          isActive: activeTab === 'BANKING',
          onClick: () => setActiveTab('BANKING'),
        }]
        : []),
    ];

  const showProfileFooter = activeTab === 'PROFILE' && !forcedReadOnly;

  const footerDeleteAction = showProfileFooter && !isNewCustomer && onDelete && canDeleteCustomerRecordPerm && initialCustomer
    ? {
      id: 'delete-customer',
      label: t('common.delete'),
      icon: <Trash2 size={16} />,
      onClick: () => onDelete(initialCustomer.id),
      variant: 'danger' as const,
    }
    : undefined;

  const footerRightActions = showProfileFooter
    ? (isEditMode
      ? [
        {
          id: 'cancel-edit',
          label: t('common.cancel'),
          onClick: handleCancelEdit,
          variant: 'secondary' as const,
        },
        {
          id: 'save-customer',
          label: initialCustomer ? t('drawer.profile.btn.update') : (isAgencyView ? t('agency.add') : t('drawer.profile.btn.create')),
          icon: isSaving
            ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
            : <Save size={18} />,
          onClick: () => {
            const form = document.getElementById('customer-form');
            if (form instanceof HTMLFormElement) {
              form.requestSubmit();
            }
          },
          disabled: isSaving,
          variant: 'primary' as const,
        },
      ]
      : [
        {
          id: 'close-drawer',
          label: t('common.close'),
          onClick: onClose,
          variant: 'secondary' as const,
        },
      ])
    : undefined;

  const headerActions = !forcedReadOnly && !isNewCustomer && !isEditMode && activeTab === 'PROFILE' ? (
    <button
      type="button"
      onClick={() => setIsEditMode(true)}
      className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white border border-white/30 rounded-lg transition-colors text-sm font-medium shadow-sm"
    >
      <Edit2 size={16} /> {t('common.edit')}
    </button>
  ) : null;

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={drawerTitle}
      subtitle={drawerSubtitle}
      widthClass="w-full md:w-[750px]"
      headerIcon={<Building2 size={22} />}
      headerActions={headerActions}
      headerTabItems={headerTabItems}
      footerDeleteAction={footerDeleteAction}
      footerRightActions={footerRightActions}
    >
      {/* PROFILE TAB (Also the default for New Customer) */}
      {activeTab === 'PROFILE' && (
        <CustomerDrawerProfile
          key={isEditMode ? 'edit' : 'view'}
          formData={formData}
          handleChange={handleChange}
          onAddressesChange={(addresses) => setFormData(prev => ({ ...prev, addresses }))}
          tagInput={tagInput}
          setTagInput={setTagInput}
          handleSubmit={handleSubmit}
          readOnly={forcedReadOnly || !isEditMode}
          isAgencyView={isAgencyView}
        />
      )}

      {/* CONTACTS TAB */}
      {activeTab === 'CONTACTS' && (
        <CustomerDrawerContacts
          contacts={localContacts}
          onAddContact={handleAddContact}
          onUpdateContact={handleUpdateContact}
          onDeleteContact={canRemoveContactPerm ? handleDeleteContact : undefined}
          readOnly={forcedReadOnly}
        />
      )}

      {/* BANKING TAB */}
      {activeTab === 'BANKING' && (
        <CustomerDrawerBankAccounts
          bankAccounts={localBankAccounts}
          onAddAccount={handleAddBankAccount}
          onUpdateAccount={handleUpdateBankAccount}
          readOnly={forcedReadOnly}
        />
      )}
    </StandardDrawer>
  );
};

export default CustomerDrawer;
