import React from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { Building2, ChevronLeft, ChevronRight, Loader2, Plus, RefreshCw } from 'lucide-react';
import UiButton from '../../../../components/uicontrols/UiButton';
import PlainTextInput from '../../../../components/uicontrols/PlainTextInput';
import UiSelect from '../../../../components/uicontrols/UiSelect';
import StandardCardList from '../../../../components/uicontrols/StandardCardList';
import StandardDrawer from '../../../../components/uicontrols/StandardDrawer';
import CardListActionButton from '../../../../components/uicontrols/CardListActionButton';
import { StatusBadge } from '../StatusBadge';
import type { TenantListItem, TenantCreatePayload } from '../../../types';
import { useLanguage } from '../../../i18n/useLanguage';

export interface TenantsDirectoryPanelProps {
  tenantSearchInput: string;
  setTenantSearchInput: Dispatch<SetStateAction<string>>;
  tenantSearch: string;
  setTenantSearch: Dispatch<SetStateAction<string>>;
  setIsCreateTenantDrawerOpen: Dispatch<SetStateAction<boolean>>;
  loadTenants: (page: number, search: string) => void | Promise<void>;
  tenantsLoading: boolean;
  tenants: TenantListItem[];
  tenantsPage: number;
  totalPages: number;
  isCreateTenantDrawerOpen: boolean;
  onCreateTenant: () => void;
  tenantCreateSaving: boolean;
  tenantCreateForm: TenantCreatePayload;
  setTenantCreateForm: Dispatch<SetStateAction<TenantCreatePayload>>;
  onOpenTenantFromDirectory: (tenant: TenantListItem) => void;
  className?: string;
};

export default function TenantsDirectoryPanel({
  tenantSearchInput,
  setTenantSearchInput,
  tenantSearch,
  setTenantSearch,
  setIsCreateTenantDrawerOpen,
  loadTenants,
  tenantsLoading,
  tenants,
  tenantsPage,
  totalPages,
  isCreateTenantDrawerOpen,
  onCreateTenant,
  tenantCreateSaving,
  tenantCreateForm,
  setTenantCreateForm,
  onOpenTenantFromDirectory
}: TenantsDirectoryPanelProps) {
  const { t } = useLanguage();
  return (
    <section>
      <StandardCardList
        title={t('tenants.title')}
        subtitle={t('tenants.subtitle')}
        titleIcon={<Building2 size={18} />}
        searchPlaceholder={t('tenants.searchPlaceholder')}
        searchValue={tenantSearchInput}
        onSearchChange={setTenantSearchInput}
        onSearchClear={() => { setTenantSearchInput(''); setTenantSearch(''); }}
        headerActions={(
          <>
            <CardListActionButton
              label={t('tenants.createTenant')}
              icon={<Plus size={16} />}
              onClick={() => setIsCreateTenantDrawerOpen(true)}
            />
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
              onClick={() => setTenantSearch(tenantSearchInput.trim())}
            >
              {t('common.search')}
            </UiButton>
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
              onClick={() => void loadTenants(1, tenantSearch)}
            >
              <RefreshCw size={14} />
              <span>{t('common.refresh')}</span>
            </UiButton>
          </>
        )}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                <th className="px-6 py-4 font-medium">{t('tenants.col.tenant')}</th>
                <th className="px-6 py-4 font-medium">{t('tenants.col.status')}</th>
                <th className="px-6 py-4 font-medium">{t('tenants.col.plan')}</th>
                <th className="px-6 py-4 font-medium">{t('tenants.col.seats')}</th>
                <th className="px-6 py-4 font-medium">{t('tenants.col.created')}</th>
              </tr>
            </thead>
            <tbody>
              {tenantsLoading ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-gray-400">
                    <Loader2 size={18} className="animate-spin inline" />
                  </td>
                </tr>
              ) : tenants.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-gray-400 text-sm">
                    {t('tenants.noTenants')}
                  </td>
                </tr>
              ) : (
                tenants.map((tenant) => (
                  <tr
                    key={tenant.id}
                    role="button"
                    tabIndex={0}
                    className="border-b border-gray-100 last:border-0 hover:bg-gray-50/80 transition-colors cursor-pointer"
                    onClick={() => onOpenTenantFromDirectory(tenant)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenTenantFromDirectory(tenant);
                      }
                    }}
                  >
                    <td className="px-6 py-4 text-sm">
                      <div className="font-semibold text-gray-900">{tenant.name}</div>
                      <div className="text-xs text-gray-400 mt-0.5">{tenant.slug}</div>
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={tenant.status} />
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700">{tenant.plan_name || '-'}</td>
                    <td className="px-6 py-4 text-sm tabular-nums text-gray-700">
                      {tenant.member_count}
                      {' / '}
                      {tenant.seat_count != null ? tenant.seat_count : '—'}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">{new Date(tenant.created_at).toLocaleDateString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-3 flex justify-between items-center border-t border-gray-100 text-sm text-gray-500">
          <span>{t('common.page')} {tenantsPage} / {totalPages}</span>
          <div className="flex gap-2">
            <UiButton
              className="inline-flex items-center px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              disabled={tenantsPage <= 1}
              onClick={() => void loadTenants(tenantsPage - 1, tenantSearch)}
            >
              <ChevronLeft size={14} />
            </UiButton>
            <UiButton
              className="inline-flex items-center px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              disabled={tenantsPage >= totalPages}
              onClick={() => void loadTenants(tenantsPage + 1, tenantSearch)}
            >
              <ChevronRight size={14} />
            </UiButton>
          </div>
        </div>
      </StandardCardList>

      {/* Create Tenant drawer */}
      <StandardDrawer
        isOpen={isCreateTenantDrawerOpen}
        onClose={() => setIsCreateTenantDrawerOpen(false)}
        title={t('tenants.create.title')}
        subtitle={t('tenants.create.subtitle')}
        widthClass="MiddleDrawerWidth"
        footerRightActions={[
          {
            label: tenantCreateSaving ? t('common.creating') : t('tenants.createTenant'),
            onClick: onCreateTenant,
            disabled: tenantCreateSaving,
            variant: 'primary'
          }
        ]}
        footerLeftActions={[
          {
            label: t('common.cancel'),
            onClick: () => setIsCreateTenantDrawerOpen(false),
            variant: 'secondary'
          }
        ]}
      >
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.create.name')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              value={tenantCreateForm.name || ''}
              onChange={(e) => setTenantCreateForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Acme Workspace"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.create.slug')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              value={tenantCreateForm.slug || ''}
              onChange={(e) => setTenantCreateForm((prev) => ({ ...prev, slug: e.target.value }))}
              placeholder="acme-workspace"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.create.status')}</label>
            <UiSelect
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              value={tenantCreateForm.status || 'trial'}
              onChange={(e) => setTenantCreateForm((prev) => ({ ...prev, status: e.target.value }))}
            >
              <option value="trial">{t('tenants.create.statusTrial')}</option>
              <option value="active">{t('tenants.create.statusActive')}</option>
              <option value="suspended">{t('tenants.create.statusSuspended')}</option>
              <option value="cancelled">{t('tenants.create.statusCancelled')}</option>
            </UiSelect>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.create.adminEmail')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              value={tenantCreateForm.adminEmail || ''}
              onChange={(e) => setTenantCreateForm((prev) => ({ ...prev, adminEmail: e.target.value }))}
              placeholder="admin@example.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.create.adminName')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              value={tenantCreateForm.adminName || ''}
              onChange={(e) => setTenantCreateForm((prev) => ({ ...prev, adminName: e.target.value }))}
              placeholder="Tenant Admin"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.create.password')}</label>
            <PlainTextInput
              type="password"
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              value={tenantCreateForm.password || ''}
              onChange={(e) => setTenantCreateForm((prev) => ({ ...prev, password: e.target.value }))}
              placeholder={t('tenants.create.passwordPlaceholder')}
            />
          </div>
        </div>
      </StandardDrawer>
    </section>
  );
}
