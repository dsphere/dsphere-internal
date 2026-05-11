import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Lightbulb, Sparkles } from 'lucide-react';
import { api } from '../../../../services/api';
import { useLanguage } from '../../../../contexts/useLanguage';
import { useNotification } from '../../../../contexts/useNotification';
import UiButton from '../../../uicontrols/UiButton';

interface SkillRecommendation {
  id: string;
  name: string;
  description: string;
  reason: string;
}

const SkillRecommendations: React.FC = () => {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const { showNotification } = useNotification();

  const { data, isLoading } = useQuery<{ data: SkillRecommendation[] }>({
    queryKey: ['skillMarketplace', 'recommendations'],
    queryFn: () => api.skillMarketplaceExt.getRecommendations(3),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const installMutation = useMutation({
    mutationFn: (skillId: string) => api.installSkillMarketplaceSkill(skillId),
    onSuccess: () => {
      showNotification(t('skill.install.success') || 'Skill installed', 'success');
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'recommendations'] });
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'skills'] });
      void queryClient.invalidateQueries({ queryKey: ['skillMarketplace', 'myInstalls'] });
    },
    onError: (err: unknown) => {
      showNotification(
        `${t('skill.install.error') || 'Failed to install skill'}: ${String((err as Error)?.message || err)}`,
        'error'
      );
    },
  });

  const recommendations = data?.data ?? [];

  if (isLoading || recommendations.length === 0) {
    return null;
  }

  return (
    <div className="px-5 pt-5 pb-2">
      <div className="flex items-center gap-2 mb-3">
        <Sparkles size={16} className="text-indigo-600" />
        <h3 className="text-sm font-semibold text-indigo-900">
          {t('skill.recommendations.title') || 'Recommended for You'}
        </h3>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {recommendations.map((rec) => (
          <div
            key={rec.id}
            className="flex items-start justify-between rounded-md bg-gradient-to-r from-indigo-50 to-purple-50 p-3"
          >
            <div className="flex-1 min-w-0 mr-2">
              <div className="font-medium text-gray-900 text-sm truncate">{rec.name}</div>
              {rec.description && (
                <div className="text-xs text-gray-500 truncate mt-0.5">{rec.description}</div>
              )}
              <div className="flex items-center gap-1 text-[10px] text-indigo-600 mt-1">
                <Lightbulb size={10} />
                {rec.reason}
              </div>
            </div>
            <UiButton
              className="shrink-0 inline-flex items-center gap-1 rounded border border-indigo-300 bg-indigo-50 px-2 py-1 text-xs text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
              disabled={installMutation.isPending}
              onClick={() => installMutation.mutate(rec.id)}
            >
              <Download size={12} />
              {t('skill.action.install') || 'Install'}
            </UiButton>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SkillRecommendations;
