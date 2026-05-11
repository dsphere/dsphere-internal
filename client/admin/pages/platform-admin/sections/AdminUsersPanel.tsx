import React from 'react';
import { Loader2, RefreshCw, Trash2, UserPlus, Users } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import UiButton from '../../../../components/uicontrols/UiButton';
import UiCheckbox from '../../../../components/uicontrols/UiCheckbox';
import PlainTextInput from '../../../../components/uicontrols/PlainTextInput';
import StandardCardList from '../../../../components/uicontrols/StandardCardList';
import StandardDrawer from '../../../../components/uicontrols/StandardDrawer';
import CardListActionButton from '../../../../components/uicontrols/CardListActionButton';
import { StatusBadge } from '../StatusBadge';
import type { OpPlatformUser } from '../../../services/authService';
import { useLanguage } from '../../../i18n/useLanguage';

export interface AdminUsersPanelProps {
  loadOpUsers: () => void | Promise<void>;
  opUsersLoading: boolean;
  opUsers: OpPlatformUser[];
  handleToggleOpUserAdmin: (u: OpPlatformUser) => void;
  handleToggleOpUserStatus: (u: OpPlatformUser) => void;
  openDeleteOpUserOtp: (u: OpPlatformUser) => void;
  isAddUserDrawerOpen: boolean;
  setIsAddUserDrawerOpen: Dispatch<SetStateAction<boolean>>;
  opUserForm: { email: string; displayName: string; isAdmin: boolean };
  setOpUserForm: Dispatch<SetStateAction<{ email: string; displayName: string; isAdmin: boolean }>>;
  opUserSaving: boolean;
  handleCreateOpUser: (e: React.FormEvent) => void;
  className?: string;
};

export default function AdminUsersPanel(p: AdminUsersPanelProps) {
  const {
    loadOpUsers,
    opUsersLoading,
    opUsers,
    handleToggleOpUserAdmin,
    handleToggleOpUserStatus,
    openDeleteOpUserOtp,
    isAddUserDrawerOpen,
    setIsAddUserDrawerOpen,
    opUserForm,
    setOpUserForm,
    opUserSaving,
    handleCreateOpUser
  } = p;
  const { t } = useLanguage();
  return (
    <section>
      <StandardCardList
        title={t('adminUsers.title')}
        subtitle={t('adminUsers.subtitle')}
        titleIcon={<Users size={18} />}
        headerActions={(
          <>
            <CardListActionButton
              label={t('adminUsers.addUser')}
              icon={<UserPlus size={16} />}
              onClick={() => setIsAddUserDrawerOpen(true)}
            />
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
              onClick={() => void loadOpUsers()}
            >
              <RefreshCw size={14} />
              <span>{t('common.refresh')}</span>
            </UiButton>
          </>
        )}
      >
        {opUsersLoading ? (
          <div className="flex justify-center items-center py-12 text-gray-400">
            <Loader2 size={24} className="animate-spin" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                  <th className="px-6 py-4 font-medium">{t('adminUsers.col.email')}</th>
                  <th className="px-6 py-4 font-medium">{t('adminUsers.col.displayName')}</th>
                  <th className="px-6 py-4 font-medium">{t('adminUsers.col.role')}</th>
                  <th className="px-6 py-4 font-medium">{t('adminUsers.col.status')}</th>
                  <th className="px-6 py-4 font-medium w-48">{t('adminUsers.col.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {opUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-gray-400 text-sm">{t('adminUsers.noUsers')}</td>
                  </tr>
                ) : (
                  opUsers.map((u) => (
                    <tr key={u.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/50 transition-colors">
                      <td className="px-6 py-4 text-sm font-mono text-gray-700">{u.email}</td>
                      <td className="px-6 py-4 text-sm text-gray-700">{u.displayName || '—'}</td>
                      <td className="px-6 py-4">
                        <StatusBadge status={u.isAdmin ? 'admin' : 'user'} />
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge status={u.status} />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5">
                          <UiButton
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-gray-200 bg-white text-gray-600 rounded-lg hover:bg-gray-50 transition-colors text-xs font-medium cursor-pointer"
                            onClick={() => handleToggleOpUserAdmin(u)}
                            title={u.isAdmin ? t('adminUsers.revokeAdmin') : t('adminUsers.makeAdmin')}
                          >
                            {u.isAdmin ? t('adminUsers.revokeAdmin') : t('adminUsers.makeAdmin')}
                          </UiButton>
                          <UiButton
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-gray-200 bg-white text-gray-600 rounded-lg hover:bg-gray-50 transition-colors text-xs font-medium cursor-pointer"
                            onClick={() => handleToggleOpUserStatus(u)}
                          >
                            {u.status === 'active' ? t('adminUsers.disable') : t('adminUsers.enable')}
                          </UiButton>
                          <UiButton
                            className="inline-flex items-center p-1.5 border border-red-200 bg-white text-red-500 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                            onClick={() => { openDeleteOpUserOtp(u); }}
                            title={t('common.delete')}
                          >
                            <Trash2 size={13} />
                          </UiButton>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </StandardCardList>

      {/* Add Admin User drawer */}
      <StandardDrawer
        isOpen={isAddUserDrawerOpen}
        onClose={() => { setIsAddUserDrawerOpen(false); setOpUserForm({ email: '', displayName: '', isAdmin: false }); }}
        title={t('adminUsers.addUser')}
        subtitle={t('adminUsers.addSubtitle')}
        widthClass="NormalDrawerWidth"
        footerRightActions={[
          {
            label: opUserSaving ? t('adminUsers.addingUser') : t('adminUsers.addUserBtn'),
            onClick: () => { void handleCreateOpUser({ preventDefault: () => {} } as React.FormEvent); },
            disabled: opUserSaving || !opUserForm.email.trim(),
            variant: 'primary'
          }
        ]}
        footerLeftActions={[
          {
            label: t('common.cancel'),
            onClick: () => { setIsAddUserDrawerOpen(false); setOpUserForm({ email: '', displayName: '', isAdmin: false }); },
            variant: 'secondary'
          }
        ]}
      >
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('adminUsers.emailAddress')}</label>
            <PlainTextInput
              type="email"
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              value={opUserForm.email}
              onChange={(e) => setOpUserForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="user@example.com"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('adminUsers.displayName')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              value={opUserForm.displayName}
              onChange={(e) => setOpUserForm((p) => ({ ...p, displayName: e.target.value }))}
              placeholder="Optional"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <UiCheckbox
              type="checkbox"
              className="w-4 h-4 accent-blue-600"
              checked={opUserForm.isAdmin}
              onChange={(e) => setOpUserForm((p) => ({ ...p, isAdmin: e.target.checked }))}
            />
            <span>{t('adminUsers.grantAdmin')}</span>
          </label>
        </div>
      </StandardDrawer>
    </section>
  );
}
