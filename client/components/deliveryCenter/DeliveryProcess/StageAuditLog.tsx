'use client';

import { useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';

const STAGE_LABEL_KEYS: Record<string, string> = {
  pre_poc: 'deliveryCenter.deliveryProcess.prePoc',
  poc: 'POC',
  pre_prod: 'deliveryCenter.deliveryProcess.preProd',
  prod: 'deliveryCenter.deliveryProcess.prod',
  maintenance: 'deliveryCenter.deliveryProcess.maintenance',
};

export interface StageAuditLogProps {
  transitions: Array<{
    id: number;
    fromStage: string;
    toStage: string;
    createdAt: string;
    createdBy: string;
    note?: string;
  }>;
  pageSize?: number;
}

export default function StageAuditLog({ transitions, pageSize = 10 }: StageAuditLogProps) {
  const { t } = useLanguage();
  const [page, setPage] = useState(0);

  if (!transitions || transitions.length === 0) {
    return null;
  }

  const totalPages = Math.ceil(transitions.length / pageSize);
  const paged = transitions.slice(page * pageSize, (page + 1) * pageSize);

  const getStageLabel = (stage: string) => {
    const key = STAGE_LABEL_KEYS[stage];
    if (!key) return stage;
    if (key.includes('.')) return t(key);
    return key;
  };

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
        <span className="text-sm font-medium text-gray-700">
          {t('deliveryCenter.deliveryProcess.auditLog')}
        </span>
      </div>
      <div className="p-4 space-y-2">
        {paged.map((transition) => (
          <div
            key={transition.id}
            className="flex items-center gap-3 text-sm"
          >
            <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs">{getStageLabel(transition.fromStage)}</span>
            <ArrowRight size={14} className="text-gray-400" />
            <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded text-xs">{getStageLabel(transition.toStage)}</span>
            {transition.note && (
              <span className="text-gray-500 text-xs truncate max-w-[200px]" title={transition.note}>{transition.note}</span>
            )}
            <span className="flex-1 text-right text-gray-400 text-xs">
              {transition.createdBy && <span className="mr-2">{transition.createdBy}</span>}
              {transition.createdAt ? new Date(transition.createdAt).toLocaleString() : ''}
            </span>
          </div>
        ))}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-gray-100 bg-gray-50">
          <span className="text-xs text-gray-500">
              {page + 1} / {totalPages}
            </span>
          <div className="flex gap-1">
            <button
              onClick={() => setPage(p => Math.max(0, p - 1))}
              disabled={page === 0}
              className="p-1 rounded hover:bg-gray-200 disabled:opacity-30"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="p-1 rounded hover:bg-gray-200 disabled:opacity-30"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
