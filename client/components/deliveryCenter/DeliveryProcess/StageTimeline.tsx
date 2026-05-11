'use client';

import { CheckCircle2, Circle } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';

const STAGE_ORDER = ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'] as const;

const STAGE_LABEL_KEYS: Record<string, string> = {
  pre_poc: 'deliveryCenter.deliveryProcess.prePoc',
  poc: 'POC',
  pre_prod: 'deliveryCenter.deliveryProcess.preProd',
  prod: 'deliveryCenter.deliveryProcess.prod',
  maintenance: 'deliveryCenter.deliveryProcess.maintenance',
};

export interface StageTimelineProps {
  currentStage: string;
  stages: Record<string, { enteredAt: string | null; completedAt: string | null }>;
  onSelectStage?: (stage: string) => void;
}

export default function StageTimeline({ currentStage, stages, onSelectStage }: StageTimelineProps) {
  const { t } = useLanguage();
  const currentIndex = STAGE_ORDER.indexOf(currentStage as (typeof STAGE_ORDER)[number]);

  const getStageLabel = (stage: string) => {
    const key = STAGE_LABEL_KEYS[stage];
    if (!key) return stage;
    if (key.includes('.')) return t(key);
    return key;
  };

  return (
    <div className="flex items-center gap-0">
      {STAGE_ORDER.map((stage, index) => {
        const isCompleted = index < currentIndex;
        const isCurrent = index === currentIndex;

        const bgClass = isCompleted
          ? 'bg-green-100 text-green-700'
          : isCurrent
            ? 'bg-blue-600 text-white'
            : 'bg-gray-100 text-gray-400';

        const Icon = isCompleted ? CheckCircle2 : Circle;

        const stageData = stages[stage];
        const enteredAt = stageData?.enteredAt;

        return (
          <div key={stage} className="flex items-center">
            <button
              onClick={() => onSelectStage?.(stage)}
              className={`flex flex-col items-center gap-1 px-3 py-2 rounded-lg transition-colors ${bgClass}`}
              disabled={!onSelectStage}
              title={enteredAt ? `${t('deliveryCenter.deliveryProcess.enteredAt')}: ${new Date(enteredAt).toLocaleString()}` : undefined}
            >
              <Icon size={20} />
              <span className="text-xs font-medium whitespace-nowrap">{getStageLabel(stage)}</span>
            </button>
            {index < STAGE_ORDER.length - 1 && <div className="w-8 h-0.5 bg-gray-300" />}
          </div>
        );
      })}
    </div>
  );
}
