import React from 'react';
import { ChevronLeft, Loader2, Trash2 } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import UiButton from '../../../../components/uicontrols/UiButton';
import PlainTextInput from '../../../../components/uicontrols/PlainTextInput';
import UiSelect from '../../../../components/uicontrols/UiSelect';
import StandardDrawer from '../../../../components/uicontrols/StandardDrawer';
import { StatusBadge } from '../StatusBadge';
import type { ImpersonationIssueResult, TenantDetail, TenantMember, TenantPlan } from '../../../types';
import { useLanguage } from '../../../i18n/useLanguage';

export interface TenantMpaPanelProps {
  /** When set, shows “Back to Tenant Directory” and full-page MPA close (navigates to /admin/tenants). Omitted in directory + row-click mode. */
  mpaMode?: boolean;
  isDrawerOpen: boolean;
  onCloseDrawer: () => void;
  navBase: string;
  tenantDetail: TenantDetail | null;
  tenantDetailLoading: boolean;
  tenantDrawerTab: 'details' | 'members';
  onTenantSubTab: (t: 'details' | 'members') => void;
  tenantFormName: string;
  setTenantFormName: Dispatch<SetStateAction<string>>;
  tenantFormStatus: string;
  setTenantFormStatus: Dispatch<SetStateAction<string>>;
  tenantFormPlanId: string;
  setTenantFormPlanId: Dispatch<SetStateAction<string>>;
  tenantFormSeatCount: string;
  setTenantFormSeatCount: Dispatch<SetStateAction<string>>;
  tenantCanEditPurchasedSeats: boolean;
  canSaveTenant: boolean;
  tenantSaving: boolean;
  onSaveTenant: () => void;
  onIssueImpersonation: () => void;
  onCopyImpersonationToken: () => void | Promise<void>;
  openSafeTenantDeleteOtp: () => void;
  forceDeleteArmed: boolean;
  setForceDeleteArmed: Dispatch<SetStateAction<boolean>>;
  requiredForceDeleteText: string;
  forceDeleteInput: string;
  setForceDeleteInput: Dispatch<SetStateAction<string>>;
  canForceDelete: boolean;
  openForceTenantDeleteOtp: () => void;
  tenantDeleteSaving: boolean;
  tenantImpersonation: ImpersonationIssueResult | null;
  plans: TenantPlan[];
  tenantMembers: TenantMember[];
  tenantMembersLoading: boolean;
  className?: string;
};

export default function TenantMpaPanel(p: TenantMpaPanelProps) {
  const {
    mpaMode = false,
    isDrawerOpen,
    onCloseDrawer,
    navBase,
    tenantDetail,
    tenantDetailLoading,
    tenantDrawerTab,
    onTenantSubTab,
    tenantFormName,
    setTenantFormName,
    tenantFormStatus,
    setTenantFormStatus,
    tenantFormPlanId,
    setTenantFormPlanId,
    tenantFormSeatCount,
    setTenantFormSeatCount,
    tenantCanEditPurchasedSeats,
    canSaveTenant,
    tenantSaving,
    onSaveTenant,
    onIssueImpersonation,
    onCopyImpersonationToken,
    openSafeTenantDeleteOtp,
    forceDeleteArmed,
    setForceDeleteArmed,
    requiredForceDeleteText,
    forceDeleteInput,
    setForceDeleteInput,
    canForceDelete,
    openForceTenantDeleteOtp,
    tenantDeleteSaving,
    tenantImpersonation,
    plans,
    tenantMembers,
    tenantMembersLoading
  } = p;
  const { t } = useLanguage();
  return (
    <section>
      {mpaMode && (
        <div className="mb-4">
          <a
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-800"
            href={`${navBase}admin/tenants`}
          >
            <ChevronLeft size={16} />
            {t('tenant.backToDirectory')}
          </a>
        </div>
      )}
      <StandardDrawer
        isOpen={isDrawerOpen}
        onClose={onCloseDrawer}
        title={tenantDetail ? tenantDetail.name : t('tenant.details')}
        subtitle={t('tenant.detailsSubtitle')}
        widthClass="OpPlatformFixedWideDrawer"
        headerTabItems={tenantDetail ? [
          {
            id: 'details',
            label: t('tenant.tabDetails'),
            isActive: tenantDrawerTab === 'details',
            onClick: () => { onTenantSubTab('details'); }
          },
          {
            id: 'members',
            label: t('tenant.tabMembers'),
            badge: tenantDetail.member_count,
            isActive: tenantDrawerTab === 'members',
            onClick: () => { onTenantSubTab('members'); }
          }
        ] : undefined}
        footerRightActions={tenantDetail && tenantDrawerTab === 'details' ? [
          {
            label: tenantSaving ? t('common.saving') : t('tenant.saveTenant'),
            onClick: onSaveTenant,
            disabled: !canSaveTenant || tenantSaving,
            variant: 'primary'
          }
        ] : undefined}
        footerLeftActions={tenantDetail && tenantDrawerTab === 'details' ? [
          {
            label: t('tenant.impersonation'),
            onClick: onIssueImpersonation,
            variant: 'secondary'
          },
          {
            label: tenantDeleteSaving ? t('common.deleting') : t('tenant.deleteSafe'),
            onClick: () => { openSafeTenantDeleteOtp(); },
            disabled: tenantDeleteSaving,
            variant: 'danger'
          },
          {
            label: forceDeleteArmed ? t('tenant.cancelForceDelete') : t('tenant.forceDelete'),
            onClick: () => setForceDeleteArmed((prev) => !prev),
            disabled: tenantDeleteSaving,
            icon: <Trash2 size={14} />,
            variant: 'danger'
          }
        ] : undefined}
      >
        {tenantDetailLoading ? (
          <div className="flex justify-center items-center py-16 text-gray-400">
            <Loader2 size={24} className="animate-spin" />
          </div>
        ) : !tenantDetail ? (
          <p className="text-gray-500 text-sm">{t('tenant.notFound')}</p>
        ) : tenantDrawerTab === 'members' ? (
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            {tenantMembersLoading ? (
              <div className="flex justify-center items-center py-16 text-gray-400">
                <Loader2 size={22} className="animate-spin" />
              </div>
            ) : tenantMembers.length === 0 ? (
              <div className="py-12 text-center text-gray-500 text-sm">
                {t('tenant.noMembers')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                      <th className="px-6 py-4 font-medium">{t('tenant.col.member')}</th>
                      <th className="px-6 py-4 font-medium">{t('tenant.col.email')}</th>
                      <th className="px-6 py-4 font-medium">{t('tenant.col.roleName')}</th>
                      <th className="px-6 py-4 font-medium">{t('tenant.col.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tenantMembers.map((member) => (
                      <tr key={member.id} className="border-b border-gray-100 last:border-0">
                        <td className="px-6 py-4 text-sm font-medium text-gray-800">
                          {member.name || '-'}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">{member.email || '-'}</td>
                        <td className="px-6 py-4 text-sm text-gray-700">
                          {member.roleNames.length > 0 ? member.roleNames.join(', ') : '-'}
                        </td>
                        <td className="px-6 py-4">
                          <StatusBadge status={member.status || 'unknown'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('common.name')}</label>
                <PlainTextInput
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                  value={tenantFormName}
                  onChange={(e) => setTenantFormName(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('common.status')}</label>
                <UiSelect
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                  value={tenantFormStatus}
                  onChange={(e) => setTenantFormStatus(e.target.value)}
                >
                  <option value="active">{t('tenants.create.statusActive')}</option>
                  <option value="trial">{t('tenants.create.statusTrial')}</option>
                  <option value="suspended">{t('tenants.create.statusSuspended')}</option>
                  <option value="cancelled">{t('tenants.create.statusCancelled')}</option>
                </UiSelect>
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenant.plan')}</label>
                <UiSelect
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                  value={tenantFormPlanId}
                  onChange={(e) => setTenantFormPlanId(e.target.value)}
                >
                  <option value="">{t('tenant.noPlan')}</option>
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>{plan.name}</option>
                  ))}
                </UiSelect>
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('tenant.purchasedSeats')}
                </label>
                <PlainTextInput
                  type="text"
                  inputMode="numeric"
                  disabled={!tenantCanEditPurchasedSeats}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none disabled:bg-gray-100 disabled:text-gray-500"
                  value={tenantFormSeatCount}
                  onChange={(e) => setTenantFormSeatCount(e.target.value.replace(/\D/g, ''))}
                  placeholder={tenantCanEditPurchasedSeats ? 'e.g. 10' : t('tenant.noActiveSubscription')}
                />
                <p className="mt-1 text-xs text-gray-500">
                  {t('tenant.membersInUse')} {tenantDetail.member_count}. {t('tenant.requiresSubscription')}
                </p>
              </div>
            </div>

            <div className="bg-gray-50 border border-dashed border-gray-300 rounded-xl p-4 grid grid-cols-2 gap-3 text-sm">
              <div><span className="font-semibold text-gray-700">{t('tenant.slug')}</span> <span className="text-gray-600">{tenantDetail.slug}</span></div>
              <div><span className="font-semibold text-gray-700">{t('tenant.membersUsed')}</span> <span className="text-gray-600">{tenantDetail.member_count}</span></div>
              <div><span className="font-semibold text-gray-700">{t('tenant.purchasedSeatsLabel')}</span> <span className="text-gray-600 tabular-nums">{tenantDetail.seat_count != null ? tenantDetail.seat_count : '—'}</span></div>
              <div><span className="font-semibold text-gray-700">{t('tenant.subscription')}</span> <span className="text-gray-600">{tenantDetail.sub_status || '-'}</span></div>
              <div><span className="font-semibold text-gray-700">{t('tenant.billingCycle')}</span> <span className="text-gray-600">{tenantDetail.billing_cycle || '-'}</span></div>
            </div>

            {forceDeleteArmed && (
              <div className="border border-red-200 bg-red-50 text-red-800 rounded-xl p-4 flex flex-col gap-3 text-sm">
                <p>
                  <strong>Force Delete</strong> {t('tenant.forceDeleteWarning')}
                </p>
                <p>Type <code className="bg-red-100 px-1.5 py-0.5 rounded font-mono text-xs">{requiredForceDeleteText}</code> {t('tenant.forceDeleteConfirmPrompt')}</p>
                <PlainTextInput
                  className="w-full border border-red-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-red-400 focus:border-transparent outline-none bg-white text-red-900"
                  value={forceDeleteInput}
                  onChange={(e) => setForceDeleteInput(e.target.value)}
                  placeholder={requiredForceDeleteText}
                />
                <div>
                  <UiButton
                    className="inline-flex items-center gap-2 px-4 py-2 border border-red-400 text-red-700 bg-white rounded-lg hover:bg-red-100 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    disabled={!canForceDelete}
                    onClick={() => { openForceTenantDeleteOtp(); }}
                  >
                    {t('tenant.executeForceDelete')}
                  </UiButton>
                </div>
              </div>
            )}

            {tenantImpersonation && (
              <div className="border border-blue-200 bg-blue-50 rounded-xl p-4 flex flex-col gap-2 text-sm text-blue-900">
                <div><strong>{t('tenant.targetUser')}</strong> {tenantImpersonation.targetUser.email}</div>
                <div><strong>{t('tenant.expiresAt')}</strong> {new Date(tenantImpersonation.expiresAt).toLocaleString()}</div>
                <div className="flex gap-2 items-center">
                  <code className="flex-1 min-w-0 truncate bg-white border border-blue-200 rounded-lg px-3 py-2 font-mono text-xs text-blue-800">
                    {tenantImpersonation.token}
                  </code>
                  <UiButton
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-2 border border-blue-300 bg-white text-blue-700 rounded-lg hover:bg-blue-100 transition-colors text-sm font-medium cursor-pointer"
                    onClick={() => void onCopyImpersonationToken()}
                  >
                    {t('common.copy')}
                  </UiButton>
                </div>
              </div>
            )}
          </div>
        )}
      </StandardDrawer>
    </section>  );
}
