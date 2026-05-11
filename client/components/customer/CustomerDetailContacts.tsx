
import React from 'react';
import { Contact, CustomerDirectoryMember } from '../../types';
import { Mail, Phone, Plus, Edit2, Trash2 } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { canUnmaskCustomerContacts } from '../../utils/accessControl';
import { maskContactEmail, maskContactPhone, maskPersonName } from '../../utils/contactPiiMask';

interface CustomerDetailContactsProps {
  contacts: Contact[];
  members?: CustomerDirectoryMember[]; // To resolve followingMember ID
  onOpenDrawer: () => void;
  viewMode?: 'grid' | 'list';
  onEditContact?: (contact: Contact) => void;
  onDeleteContact?: (contactId: string) => void;
  hideContactInfo?: boolean; // Hide phone/email and add button (for project detail view)
  hideFollowingMemberColumn?: boolean;
  hideAddButton?: boolean;
  readOnly?: boolean;
}

const CustomerDetailContacts: React.FC<CustomerDetailContactsProps> = ({
  contacts,
  members = [],
  onOpenDrawer,
  viewMode = 'grid',
  onEditContact,
  onDeleteContact,
  hideContactInfo = false,
  hideFollowingMemberColumn = false,
  hideAddButton = false,
  readOnly = false
}) => {
  const { t } = useLanguage();
  const { user } = useAuth();

  const canViewUnmaskedContactPii = canUnmaskCustomerContacts(user);
  const toDisplayText = (value: unknown): string => {
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return '';
  };

  const contactDisplay = (contact: Contact) => {
    const name = toDisplayText(contact.name);
    const email = toDisplayText(contact.email);
    const phone = toDisplayText(contact.phone);

    if (canViewUnmaskedContactPii) {
      return {
        name,
        email,
        phone,
      };
    }
    return {
      name: maskPersonName(name),
      email: maskContactEmail(email),
      phone: maskContactPhone(phone),
    };
  };

  const getMemberName = (id?: unknown) => {
    if (!id) return '-';
    const memberId = toDisplayText(id);
    if (!memberId) return '-';

    const m = members.find(m => m.id === memberId);
    return m ? m.name : memberId; // Fallback to ID if not found
  };

  if (viewMode === 'list') {
    return (
      <div className="w-full">
        {!hideContactInfo && !hideAddButton && (
          <div className="flex justify-end px-6 py-3 border-b border-gray-100 bg-white">
            <button
              onClick={onOpenDrawer}
              className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
            >
              <Plus size={16} />
              {t('detail.addContact')}
            </button>
          </div>
        )}
        <div className="bg-white border border-gray-200 overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t('drawer.contacts.name')}
                </th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t('drawer.contacts.role')}
                </th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t('drawer.contacts.gender')}
                </th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {t('drawer.contacts.channel')}
                </th>
                {!hideFollowingMemberColumn && (
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('drawer.contacts.followingMember')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {contacts.map((contact) => {
                const d = contactDisplay(contact);
                const role = toDisplayText(contact.role);
                const genderKey = toDisplayText(contact.gender).toLowerCase();
                const communicationChannel = toDisplayText(contact.communicationChannel);
                return (
                <tr
                  key={contact.id}
                  className={`hover:bg-blue-50/20 transition-colors group ${onEditContact && !readOnly ? 'cursor-pointer' : ''}`}
                  onClick={onEditContact && !readOnly ? () => onEditContact(contact) : undefined}
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <div className="flex-shrink-0 h-8 w-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-xs ring-2 ring-white">
                        {(d.name || '?').charAt(0)}
                      </div>
                      <div className="ml-4">
                        <div className="text-sm font-medium text-gray-900">{d.name || '-'}</div>
                        {!hideContactInfo && (
                          <div className="text-xs text-gray-500 space-y-1">
                            {d.email ? (
                              <div className="flex items-center gap-1"><Mail size={10} /> {d.email}</div>
                            ) : null}
                            {d.phone ? (
                              <div className="flex items-center gap-1"><Phone size={10} /> {d.phone}</div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800">
                      {role || '-'}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {genderKey ? t(`drawer.contacts.gender.${genderKey}`) : '-'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {communicationChannel || '-'}
                  </td>
                  {!hideFollowingMemberColumn && (
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 relative">
                      {getMemberName(contact.followingMember)}

                      {/* Hover Actions Overlay */}
                      {!readOnly && (onEditContact || onDeleteContact) && (
                        <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center gap-1 bg-white shadow-sm border border-gray-200 rounded-lg p-1 z-10">
                          {onEditContact && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditContact(contact);
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap"
                            >
                              <Edit2 size={14} />
                              {t('common.edit')}
                            </button>
                          )}
                          {onEditContact && onDeleteContact && <div className="w-px h-4 bg-gray-200 mx-1"></div>}
                          {onDeleteContact && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteContact(contact.id);
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap"
                            >
                              <Trash2 size={14} />
                              {t('common.delete')}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
              })}
              {contacts.length === 0 && (
                <tr>
                  <td colSpan={hideFollowingMemberColumn ? 4 : 5} className="px-6 py-12 text-center text-gray-500 text-sm">
                    {t('drawer.contacts.empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {contacts.map(contact => {
        const d = contactDisplay(contact);
        const role = toDisplayText(contact.role);
        return (
        <div key={contact.id} className="bg-white p-4 rounded-lg shadow-sm border border-gray-200 flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold shrink-0">
            {(d.name || '?').charAt(0)}
          </div>
          <div className="overflow-hidden">
            <h4 className="font-semibold text-gray-800 truncate">{d.name || '-'}</h4>
            <p className="text-sm text-gray-500 mb-2 truncate">{role || '-'}</p>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-gray-600 truncate">
                <Mail size={12} className="shrink-0" />
                {d.email || '-'}
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-600 truncate">
                <Phone size={12} className="shrink-0" />
                {d.phone || '-'}
              </div>
            </div>
          </div>
        </div>
      );
      })}
      {!readOnly && (
        <button
          onClick={onOpenDrawer}
          className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-gray-300 rounded-lg text-gray-400 hover:border-blue-400 hover:text-blue-500 transition-colors"
        >
          <Plus size={24} className="mb-2" />
          <span className="text-sm font-medium">{t('detail.addContact')}</span>
        </button>
      )}
    </div>
  );
};

export default CustomerDetailContacts;
