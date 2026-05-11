import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { interpolateLocale } from '../../utils/interpolateLocale';
import type { KnowledgeSource } from '../../services/api/knowledgeSources';

/**
 * TaskKnowledgeSourcesHint
 *
 * Surfaces the knowledge-source attachments that the server auto-mounts into
 * every task's workspace (`listKnowledgeSourcesForTenant` — tri-state: caller
 * sees own-tenant rows + NULL globals such as llm-wiki).
 *
 * Collapsed by default. Empty list renders a discovery hint that links
 * directly to the Technical Center → Knowledge Sources editor.
 */
const TaskKnowledgeSourcesHint: React.FC = () => {
  const { t } = useLanguage();
  const { data, isLoading } = useQuery<{ data: KnowledgeSource[]; total: number }>({
    queryKey: ['dsphereKnowledgeSources', 'list'],
    queryFn: () => api.dsphereKnowledgeSources.list(),
    staleTime: 60_000,
    retry: 1,
  });
  const [expanded, setExpanded] = useState(false);

  const sources = useMemo(() => {
    const rows = Array.isArray(data?.data) ? data!.data : [];
    // is_active=0 rows are soft-deleted; the list endpoint already filters
    // them but double-check here in case the contract changes.
    return rows.filter((r) => r.is_active !== 0);
  }, [data]);

  if (isLoading) return null;

  if (sources.length === 0) {
    return (
      <div
        role="note"
        data-testid="task-knowledge-empty"
        className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900"
      >
        <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-600" />
        <div className="flex-1">
          <span>{t('dsphere.orchestrator.knowledge.empty')}</span>
          <a
            href="/technical-center/knowledge-sources"
            target="_blank"
            rel="noreferrer"
            className="ml-2 text-amber-800 underline hover:text-amber-900"
          >
            {t('dsphere.orchestrator.knowledge.configure')}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="task-knowledge-hint"
      className="border-b border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-700"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="inline-flex items-center gap-1.5 hover:text-gray-900"
      >
        {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <BookOpen size={12} className="text-gray-500" />
        <span>
          {interpolateLocale(t('dsphere.orchestrator.knowledge.linkedCount'), { n: String(sources.length) })}
        </span>
      </button>
      {expanded ? (
        <ul className="mt-1.5 pl-5 list-disc space-y-1 text-gray-600">
          {sources.map((src) => {
            const cfg = src.config_json || {};
            const gitUrl = typeof cfg.git_url === 'string' ? cfg.git_url : '';
            const branch = typeof cfg.branch === 'string' && cfg.branch ? cfg.branch : 'main';
            return (
              <li key={src.id}>
                <span className="font-medium">{src.name}</span>
                <span className="ml-1 text-gray-400">
                  (
                  {src.source_type}
                  {src.tenant_id === null ? t('dsphere.orchestrator.knowledge.globalSuffix') : ''}
                  )
                </span>
                {src.source_type === 'git' && gitUrl ? (
                  <div className="ml-0 text-gray-500 font-mono text-[11px] break-all">
                    {gitUrl}{branch !== 'main' ? ` · ${branch}` : ''}
                  </div>
                ) : null}
              </li>
            );
          })}
          <li className="list-none pt-1">
            <a
              href="/technical-center/knowledge-sources"
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 underline hover:text-blue-800"
            >
              {t('dsphere.orchestrator.knowledge.manage')}
            </a>
          </li>
        </ul>
      ) : null}
    </div>
  );
};

export default TaskKnowledgeSourcesHint;
