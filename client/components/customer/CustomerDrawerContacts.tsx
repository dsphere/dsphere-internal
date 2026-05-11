
import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Contact, CustomerDirectoryMember } from '../../types';
import { Mail, Phone, Plus, X, Save, User, Briefcase, Users, MessageSquare, Edit2, Trash2, ChevronDown } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission, canUnmaskCustomerContacts, canDeleteCustomerContact } from '../../utils/accessControl';
import { maskContactEmail, maskContactPhone, maskPersonName } from '../../utils/contactPiiMask';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';

interface CustomerDrawerContactsProps {
  contacts?: Contact[];
  onAddContact?: (contact: Omit<Contact, 'id'>) => Promise<void>;
  onUpdateContact?: (contact: Contact) => Promise<void>;
  onDeleteContact?: (contactId: string) => Promise<void>;
  readOnly?: boolean;
}

const CustomerDrawerContacts: React.FC<CustomerDrawerContactsProps> = ({
  contacts = [],
  onAddContact,
  onUpdateContact,
  onDeleteContact,
  readOnly = false
}) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const canEditCustomers = hasApiPermission(user, 'CUSTOMERS', 'EDIT');
  const canRemoveContact = canDeleteCustomerContact(user);
  const [searchParams, setSearchParams] = useSearchParams();

  const updateParams = (newParams: Record<string, string | null>) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      Object.entries(newParams).forEach(([key, value]) => {
        if (value === null) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      });
      return next;
    }, { replace: true });
  };

  const drawerContactAction = searchParams.get('drawerContactAction');
  const drawerContactId = searchParams.get('drawerContactId');

  const isFormOpen = drawerContactAction === 'add' || (drawerContactAction === 'edit' && !!drawerContactId);
  const editingId = drawerContactAction === 'edit' ? drawerContactId : null;
  const showDeleteDialog = drawerContactAction === 'delete';
  const contactToDelete = drawerContactId;

  const canViewUnmaskedContactPii = canUnmaskCustomerContacts(user);

  const contactTableDisplay = (contact: Contact) => {
    if (canViewUnmaskedContactPii) {
      return {
        name: contact.name || '',
        email: contact.email || '',
        phone: contact.phone || '',
      };
    }
    return {
      name: maskPersonName(contact.name || ''),
      email: maskContactEmail(contact.email || ''),
      phone: maskContactPhone(contact.phone || ''),
    };
  };

  const [formData, setFormData] = useState<Partial<Contact>>({
    name: '',
    gender: 'Male',
    role: '',
    email: '',
    phone: '',
    followingMember: '',
    communicationChannel: ''
  });

  const [isSaving, setIsSaving] = useState(false);
  const [availableChannels, setAvailableChannels] = useState<string[]>([]);
  const [availableMembers, setAvailableMembers] = useState<CustomerDirectoryMember[]>([]);

  // Dialog State - URL driven now
  // Replaced local state with URL params: drawerContactAction, drawerContactId


  const PREDEFINED_ROLES = [
    'Security Team',
    'Purchase Team',
    'Business Team',
    'Legal Team',
    'Finance Team',
    'IT Team'
  ];

  const ROLE_KEY_MAP: Record<string, string> = {
    'Security Team': 'role.securityTeam',
    'Purchase Team': 'role.purchaseTeam',
    'Business Team': 'role.businessTeam',
    'Legal Team': 'role.legalTeam',
    'Finance Team': 'role.financeTeam',
    'IT Team': 'role.itTeam'
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        const channels = await api.getCommunicationChannels();
        const members = await api.getCustomerDirectoryMembers();
        setAvailableChannels(channels);
        setAvailableMembers(members);
      } catch (e) {
        console.error("Failed to load dropdown options", e);
      }
    };
    loadData();
  }, []);

  useEffect(() => {
    if (!readOnly) return;
    if (isFormOpen || showDeleteDialog) {
      updateParams({ drawerContactAction: null, drawerContactId: null });
    }
  }, [readOnly, isFormOpen, showDeleteDialog]);

  const handleAddNew = () => {
    // Reset form data when opening add form
    setFormData({ name: '', gender: 'Male', role: '', email: '', phone: '', followingMember: '', communicationChannel: '' });
    updateParams({ drawerContactAction: 'add', drawerContactId: null });
  };

  const handleEdit = (contact: Contact) => {
    setFormData({ ...contact });
    updateParams({ drawerContactAction: 'edit', drawerContactId: contact.id });
  };

  const confirmDelete = (id: string) => {
    updateParams({ drawerContactAction: 'delete', drawerContactId: id });
  };

  const handleDelete = async () => {
    if (contactToDelete && onDeleteContact) {
      await onDeleteContact(contactToDelete);
      updateParams({ drawerContactAction: null, drawerContactId: null });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (editingId && onUpdateContact) {
        // Update existing
        const payload: Contact = { ...formData, id: editingId } as Contact;
        if (!canEditCustomers) {
          delete (payload as Partial<Contact>).followingMember;
        }
        await onUpdateContact(payload);
      } else if (onAddContact) {
        // Create new
        const payload = { ...formData } as Omit<Contact, 'id'>;
        if (!canEditCustomers) {
          delete (payload as Partial<Omit<Contact, 'id'>>).followingMember;
        }
        await onAddContact(payload);
      }
      updateParams({ drawerContactAction: null, drawerContactId: null });
      setFormData({ name: '', gender: 'Male', role: '', email: '', phone: '', followingMember: '', communicationChannel: '' });
    } catch (error) {
      console.error(error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="p-6 space-y-4">
      {/* Add Button */}
      {!readOnly && !isFormOpen && onAddContact && (
        <button
          onClick={handleAddNew}
          className="w-full py-3 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-colors flex items-center justify-center gap-2 font-medium"
        >
          <Plus size={18} /> {t('drawer.contacts.addNew')}
        </button>
      )}

      {/* Add/Edit Form */}
      {!readOnly && isFormOpen && (
        <div className="bg-gray-50 p-4 rounded-xl border border-blue-200 animate-fade-in shadow-sm">
          <div className="flex justify-between items-center mb-3">
            <h4 className="font-semibold text-gray-800">{editingId ? t('drawer.contacts.title.edit') : t('drawer.contacts.title.add')}</h4>
            <button onClick={() => updateParams({ drawerContactAction: null, drawerContactId: null })} className="text-gray-400 hover:text-gray-600">
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.contacts.name')}</label>
                <div className="relative">
                  <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    required
                    value={formData.name || ''}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="Full Name"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.contacts.role')}</label>
                <div className="relative">
                  <Briefcase size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none z-10" />
                  <select
                    value={formData.role || ''}
                    onChange={e => setFormData({ ...formData, role: e.target.value })}
                    className="w-full pl-8 pr-10 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none cursor-pointer"
                  >
                    <option value="">Select Role...</option>
                    {PREDEFINED_ROLES.map(role => (
                      <option key={role} value={role}>{t(ROLE_KEY_MAP[role] || role)}</option>
                    ))}
                    {/* Fallback for existing values not in list */}
                    {formData.role && !PREDEFINED_ROLES.includes(formData.role) && (
                      <option value={formData.role}>{formData.role}</option>
                    )}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                </div>
              </div>
            </div>

            {/* Gender and Email */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.contacts.gender')}</label>
                <div className="relative">
                  <select
                    value={formData.gender || 'Male'}
                    onChange={e => setFormData({ ...formData, gender: e.target.value as 'Male' | 'Female' })}
                    className="w-full px-3 py-2 pr-10 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none"
                  >
                    <option value="Male">{t('drawer.contacts.gender.male')}</option>
                    <option value="Female">{t('drawer.contacts.gender.female')}</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.contacts.email')}</label>
                <div className="relative">
                  <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="email"
                    value={formData.email || ''}
                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="email@company.com"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.contacts.phone')}</label>
                <div className="relative">
                  <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="tel"
                    value={formData.phone || ''}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="+1..."
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.contacts.channel')}</label>
                <div className="relative">
                  <MessageSquare size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                  <select
                    value={formData.communicationChannel || ''}
                    onChange={e => setFormData({ ...formData, communicationChannel: e.target.value })}
                    className="w-full pl-8 pr-10 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none cursor-pointer"
                  >
                    <option value="">Select Channel...</option>
                    {availableChannels.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                </div>
              </div>
            </div>

            {/* Following member: server enforces CUSTOMERS EDIT; UI uses canEditCustomers from parent readOnly */}
            <div>
              {canEditCustomers ? (
                <MemberSingleSelect
                  members={availableMembers}
                  selectedId={availableMembers.find(m => m.name === formData.followingMember)?.id || null}
                  onChange={(id) => {
                    const selectedMember = availableMembers.find(m => m.id === id);
                    setFormData({ ...formData, followingMember: selectedMember?.name || '' });
                  }}
                  label={t('drawer.contacts.followingMember')}
                  placeholder="Select Member..."
                  allowClear={true}
                />
              ) : (
                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.contacts.followingMember')}</label>
                  <div className="mt-1 px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-600">
                    {formData.followingMember || '-'}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => updateParams({ drawerContactAction: null, drawerContactId: null })}
                className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-200 rounded-lg"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : <><Save size={14} /> {t('drawer.contacts.save')}</>}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Data Table View */}
      {contacts.length === 0 && !isFormOpen ? (
        <div className="text-center py-10 bg-white rounded-xl border border-dashed border-gray-300">
          <p className="text-gray-500">{t('drawer.contacts.empty')}</p>
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                  <th className="px-4 py-3 font-medium">{t('drawer.contacts.name')} / {t('drawer.contacts.role')}</th>
                  <th className="px-4 py-3 font-medium">{t('drawer.contacts.gender')}</th>
                  <th className="px-4 py-3 font-medium">Contact</th>
                  <th className="px-4 py-3 font-medium">{t('drawer.contacts.channel')}</th>
                  <th className="px-4 py-3 font-medium">{t('drawer.contacts.followingMember')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {contacts.map((contact) => {
                  const d = contactTableDisplay(contact);
                  return (
                  <tr key={contact.id} className="hover:bg-blue-50/20 transition-colors group">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-xs shrink-0">
                          {(d.name || '?').charAt(0)}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-gray-800">{d.name || '-'}</div>
                          <div className="text-xs text-gray-500">{t(ROLE_KEY_MAP[contact.role] || contact.role)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {contact.gender ? t(`drawer.contacts.gender.${contact.gender.toLowerCase()}`) : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs text-gray-600">
                          <Mail size={12} className="text-gray-400" />
                          {d.email || '-'}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-gray-600">
                          <Phone size={12} className="text-gray-400" />
                          {d.phone || '-'}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {contact.communicationChannel ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                          {contact.communicationChannel}
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 relative">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          {contact.followingMember ? (
                            <>
                              <User size={12} className="text-gray-400" />
                              <span className="text-xs text-gray-700">{contact.followingMember}</span>
                            </>
                          ) : (
                            <span className="text-xs text-gray-400">-</span>
                          )}
                        </div>

                        {!readOnly && (
                        <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity absolute right-4 top-1/2 -translate-y-1/2">
                          <button
                            onClick={() => handleEdit(contact)}
                            className="p-1.5 bg-white text-blue-600 border border-gray-200 rounded shadow-sm hover:bg-blue-50 hover:border-blue-200 transition-colors"
                            title={t('common.edit')}
                          >
                            <Edit2 size={14} />
                          </button>
                          {canRemoveContact && (
                          <button
                            onClick={() => confirmDelete(contact.id)}
                            className="p-1.5 bg-white text-red-600 border border-gray-200 rounded shadow-sm hover:bg-red-50 hover:border-red-200 transition-colors"
                            title={t('common.delete')}
                          >
                            <Trash2 size={14} />
                          </button>
                          )}
                        </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showDeleteDialog}
        title={t('dialog.confirmDelete.title')}
        message={t('dialog.confirmDelete.message')}
        onConfirm={handleDelete}
        onCancel={() => updateParams({ drawerContactAction: null, drawerContactId: null })}
      />
    </div>
  );
};

export default CustomerDrawerContacts;
