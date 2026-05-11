import React from 'react';
import { type DlpPolicy, getTypeLabel, getActionLabel } from './types';
import { useLanguage } from '../../contexts/useLanguage';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

interface DlpPolicyTableProps {
  policies: DlpPolicy[];
  loading: boolean;
  onCardClick?: (policy: DlpPolicy) => void;
}

const getTypeBadgeClass = (type: string): string => {
  const normalizedType = type.startsWith('dlp_') ? type.slice(4) : type;
  const colors: Record<string, string> = {
    email: 'bg-blue-100 text-blue-700 border-blue-200',
    phone: 'bg-green-100 text-green-700 border-green-200',
    credit_card: 'bg-red-100 text-red-700 border-red-200',
    ssn: 'bg-orange-100 text-orange-700 border-orange-200',
    api_key: 'bg-purple-100 text-purple-700 border-purple-200',
    custom_regex: 'bg-gray-100 text-gray-700 border-gray-200',
  };
  return colors[normalizedType] || 'bg-gray-100 text-gray-700 border-gray-200';
};

const getActionBadgeClass = (action: string): string => {
  const colors: Record<string, string> = {
    log: 'bg-gray-100 text-gray-600 border-gray-200',
    mask: 'bg-yellow-100 text-yellow-700 border-yellow-200',
    block: 'bg-red-100 text-red-700 border-red-200',
  };
  return colors[action] || 'bg-gray-100 text-gray-600 border-gray-200';
};

const formatDate = (dateStr: string): string => {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const DlpPolicyTable: React.FC<DlpPolicyTableProps> = ({
  policies,
  loading,
  onCardClick,
}) => {
  const { t } = useLanguage();
  const tr = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };
  const localizeTypeLabel = (type: string) => {
    const normalizedType = type.startsWith('dlp_') ? type.slice(4) : type;
    const labels: Record<string, string> = {
      email: tr('dlp.type.email', 'Email Addresses'),
      phone: tr('dlp.type.phone', 'Phone Numbers'),
      credit_card: tr('dlp.type.creditCard', 'Credit Card Numbers'),
      ssn: tr('dlp.type.ssn', 'SSN / ID Numbers'),
      api_key: tr('dlp.type.apiKey', 'API Keys / Secrets'),
      custom_regex: tr('dlp.type.customRegex', 'Custom Regex'),
    };
    return labels[normalizedType] || getTypeLabel(normalizedType);
  };
  const localizeActionLabel = (action: string) => {
    const labels: Record<string, string> = {
      log: tr('dlp.action.log', 'Log Only'),
      mask: tr('dlp.action.mask', 'Mask & Allow'),
      block: tr('dlp.action.block', 'Block Request'),
    };
    return labels[action] || getActionLabel(action);
  };
  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (policies.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        {tr('dlp.table.empty', 'No DLP policies configured. Add a policy to get started.')}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto flex-1">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
            <th className="px-6 py-4 font-medium">{tr('dlp.table.col.name', 'Name')}</th>
            <th className="px-6 py-4 font-medium">{tr('dlp.table.col.type', 'Type')}</th>
            <th className="px-6 py-4 font-medium">{tr('dlp.table.col.action', 'Action')}</th>
            <th className="px-6 py-4 font-medium">{tr('dlp.table.col.priority', 'Priority')}</th>
            <th className="px-6 py-4 font-medium">{tr('dlp.table.col.createdBy', 'Created By')}</th>
            <th className="px-6 py-4 font-medium">{tr('dlp.table.col.updated', 'Updated')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {policies.map((policy) => (
            <tr
              key={policy.id}
              onClick={() => onCardClick?.(policy)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onCardClick?.(policy);
                }
              }}
              tabIndex={0}
              className="hover:bg-blue-50/30 transition-colors cursor-pointer"
            >
              <td className="px-6 py-4 whitespace-nowrap">
                <div className="flex items-center gap-2">
                  <span className={`font-medium ${policy.enabled ? 'text-gray-900' : 'text-gray-400'}`}>
                    {policy.name}
                  </span>
                  {!policy.enabled && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">
                      {tr('common.disabled', 'Disabled')}
                    </span>
                  )}
                </div>
              </td>
              <td className="px-6 py-4 whitespace-nowrap">
                <span className={`text-xs px-2 py-1 rounded-full border ${getTypeBadgeClass(policy.type)}`}>
                  {localizeTypeLabel(policy.type)}
                </span>
              </td>
              <td className="px-6 py-4 whitespace-nowrap">
                <span className={`text-xs px-2 py-1 rounded-full border ${getActionBadgeClass(policy.config?.action || 'log')}`}>
                  {localizeActionLabel(policy.config?.action || 'log')}
                </span>
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {policy.priority}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                <UserNameAvatar
                  name={policy.created_by_name || policy.created_by || ''}
                  avatarUrl={policy.created_by_avatar_url || null}
                  avatarSize={20}
                />
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatDate(policy.updated_at)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default DlpPolicyTable;
