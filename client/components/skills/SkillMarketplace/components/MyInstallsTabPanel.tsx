import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ExternalLink, Trash2 } from 'lucide-react';
import { api } from '../../../../services/api';
import { useLanguage } from '../../../../contexts/useLanguage';
import { useNotification } from '../../../../contexts/useNotification';
import ListHoverActionButton from '../../../uicontrols/ListHoverActionButton';
import UiButton from '../../../uicontrols/UiButton';
import type { SkillItem } from '../types';

interface MyInstallsTabPanelProps {
  onOpenSkill?: (skill: SkillItem) => void;
}

interface MyInstallRow {
  id: string;
  installed_at: string;
  skill: SkillItem;
}

const MyInstallsTabPanel: React.FC<MyInstallsTabPanelProps> = ({ onOpenSkill }) => {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const { showNotification } = useNotification();

  const { data, isLoading, error, refetch } = useQuery<{ data: MyInstallRow[]; total: number }>({
    queryKey: ['skillMarketplace', 'myInstalls'],
    queryFn: () => api.skillMarketplaceExt.listMyInstalls(),
    retry: false,
  });

  const uninstallMutation = useMutation({
    mutationFn: (skillId: string) => api.skillMarketplaceExt.uninstallSkill(skillId),
    onSuccess: () => {
      showNotification(t('skill.uninstall.success') || 'Skill uninstalled', 'success');
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'myInstalls'] });
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'skills'] });
    },
    onError: (err: unknown) => {
      showNotification(
        `${t('skill.uninstall.error') || 'Failed to uninstall skill'}: ${String((err as Error)?.message || err)}`,
        'error'
      );
    },
  });

  const rows = data?.data ?? [];

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '-';
    try {
      return new Date(dateStr).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '-';
    }
  };

  return (
    <div className="space-y-4">
      {isLoading ? (
        <div className="p-4 text-sm text-gray-500">{t('common.loading') || 'Loading...'}</div>
      ) : error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <div className="font-semibold">{t('skill.myInstalls.loadError') || 'Failed to load installed skills'}</div>
          <div className="mt-1 text-xs">{String((error as Error)?.message || error)}</div>
          <UiButton
            className="mt-2 rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-700"
            onClick={() => void refetch()}
          >
            {t('common.retry') || 'Retry'}
          </UiButton>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-16 text-center">
          <Download size={32} className="mx-auto text-gray-400 mb-3" />
          <p className="text-sm text-gray-600 font-medium">
            {t('skill.myInstalls.empty') || 'No skills installed yet'}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {t('skill.myInstalls.emptyHint') || 'Browse the skill catalog and install skills to use them in your CLI.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                <th className="px-6 py-4 font-medium">{t('skill.field.name') || 'Skill'}</th>
                <th className="px-6 py-4 font-medium">{t('skill.field.version') || 'Version'}</th>
                <th className="px-6 py-4 font-medium">{t('skill.myInstalls.installedAt') || 'Installed'}</th>
                <th className="px-6 py-4 font-medium text-center">{t('common.status') || 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((row) => {
                const skill: Partial<SkillItem> = row.skill || {};
                const skillId = String(skill.id || '');
                return (
                  <tr
                    key={row.id}
                    className="group cursor-pointer hover:bg-indigo-50/40 transition-colors"
                    onClick={() => {
                      if (!onOpenSkill || !skillId) return;
                      onOpenSkill(skill as SkillItem);
                    }}
                  >
                    <td className="px-6 py-4 text-sm text-gray-700">
                      <div className="font-medium text-gray-800">{skill.name || '-'}</div>
                      {skill.description ? (
                        <div className="text-xs text-gray-500 mt-1">{skill.description}</div>
                      ) : null}
                      {Array.isArray(skill.tags) && skill.tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {skill.tags.map((tag) => (
                            <span key={`${skill.id || row.id}-${tag}`} className="inline-flex px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600">
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700">{skill.version || '-'}</td>
                    <td className="px-6 py-4 text-xs text-gray-500">{formatDate(row.installed_at)}</td>
                    <td className="px-6 py-4 text-sm text-center align-middle">
                      <div className="relative flex min-h-[32px] items-center justify-center">
                        <span className="inline-flex whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-700">
                          {t('common.installed') || 'Installed'}
                        </span>
                        {skillId ? (
                          <div className="absolute right-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                            {onOpenSkill ? (
                              <ListHoverActionButton
                                variant="neutral"
                                title={t('common.view') || 'View'}
                                onClick={() => onOpenSkill(skill as SkillItem)}
                                icon={<ExternalLink size={12} />}
                                label={t('common.view') || 'View'}
                              />
                            ) : null}
                            <ListHoverActionButton
                              variant="danger"
                              disabled={uninstallMutation.isPending}
                              title={t('skill.action.uninstall') || 'Uninstall'}
                              onClick={() => uninstallMutation.mutate(skillId)}
                              icon={<Trash2 size={12} />}
                              label={t('skill.action.uninstall') || 'Uninstall'}
                            />
                          </div>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default MyInstallsTabPanel;
