import React from 'react';
import { Zap } from 'lucide-react';
import { LLMLogo } from '../../../uicontrols/LLMCombox';
import { useLanguage } from '../../../../contexts/useLanguage';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';

export type WalletAiUsageRow = {
  id: string;
  operation: string;
  provider: string;
  model_name: string;
  model_source: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  charged_credits: number;
  status: string;
  created_at: string | null;
  user_name: string | null;
  user_avatar_url: string | null;
};

interface WalletAiUsageTableProps {
  rows: WalletAiUsageRow[];
  loading: boolean;
}

const STATUS_STYLES: Record<string, string> = {
  charged: 'bg-red-50 text-red-700',
  skipped: 'bg-gray-100 text-gray-500',
  estimated: 'bg-amber-50 text-amber-700',
  failed: 'bg-red-100 text-red-600',
};

function formatTokens(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

const WalletAiUsageTable: React.FC<WalletAiUsageTableProps> = ({ rows, loading }) => {
  const { t } = useLanguage();
  const operationLabels: Record<string, string> = {
    ai_usage: t('wallet.aiOperation.aiUsage'),
    ai_chat: t('wallet.aiOperation.aiChat'),
    coding_instruction: t('wallet.aiOperation.codingInstruction'),
    prd_generation: t('wallet.aiOperation.prdGeneration'),
    skill_marketplace: t('wallet.aiOperation.skillMarketplace'),
  };
  const statusLabels: Record<string, string> = {
    charged: t('wallet.aiStatus.charged'),
    skipped: t('wallet.aiStatus.skipped'),
    estimated: t('wallet.aiStatus.estimated'),
    failed: t('wallet.aiStatus.failed'),
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wider text-gray-500">
            <th className="px-5 py-3 font-medium">{t('wallet.aiTable.user')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.aiTable.model')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.aiTable.module')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.aiTable.tokens')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.aiTable.creditsCharged')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.aiTable.status')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.aiTable.time')}</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={7} className="px-5 py-10 text-center text-sm text-gray-400">
                {t('wallet.aiUsage.loading')}
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-5 py-10 text-center text-sm text-gray-400">
                {t('wallet.aiUsage.empty')}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.id} className="border-b border-gray-100 text-sm text-gray-700">
                <td className="px-5 py-4">
                  <UserNameAvatar name={row.user_name} avatarUrl={row.user_avatar_url} />
                </td>
                <td className="px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <LLMLogo
                      option={{
                        value: row.id,
                        label: `${row.provider || '-'} - ${row.model_name || '-'}`,
                        provider: row.provider,
                        modelName: row.model_name,
                      }}
                      sizeClass="w-6 h-6"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-gray-800">{row.model_name || '-'}</div>
                      <div className="truncate text-xs text-gray-400">{row.provider || '-'}</div>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                    <Zap size={10} />
                    {operationLabels[row.operation] || row.operation}
                  </span>
                </td>
                <td className="px-5 py-4 tabular-nums">
                  <div className="text-gray-700">{formatTokens(row.total_tokens)} {t('wallet.aiToken.total')}</div>
                  <div className="text-xs text-gray-400">
                    {formatTokens(row.prompt_tokens)} {t('wallet.aiToken.input')} / {formatTokens(row.completion_tokens)} {t('wallet.aiToken.output')}
                  </div>
                </td>
                <td className="px-5 py-4 font-medium tabular-nums text-red-600">
                  {row.charged_credits > 0 ? `-${row.charged_credits.toLocaleString()}` : '0'} {t('wallet.unit.credits')}
                </td>
                <td className="px-5 py-4">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[row.status] || 'bg-gray-100 text-gray-600'}`}>
                    {statusLabels[row.status] || row.status}
                  </span>
                </td>
                <td className="px-5 py-4 text-gray-500">
                  {row.created_at ? new Date(row.created_at).toLocaleString() : '-'}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};

export default WalletAiUsageTable;
