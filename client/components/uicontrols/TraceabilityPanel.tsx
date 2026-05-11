import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Building2, Ticket, Rocket, Bug, FileText, ChevronDown, ChevronRight, Package } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import type { TraceNode } from '../../services/api/apiClient/modules/mixinSearchRecentMywork';

interface TraceabilityPanelProps {
  entityType: string;
  entityId: string;
}

const TYPE_CONFIG: Record<string, { icon: React.ReactNode; labelKey: string; color: string }> = {
  customer: { icon: <Building2 size={14} />, labelKey: 'traceability.type.customer', color: 'text-blue-600 bg-blue-50' },
  ticket: { icon: <Ticket size={14} />, labelKey: 'traceability.type.ticket', color: 'text-amber-600 bg-amber-50' },
  requirement: { icon: <FileText size={14} />, labelKey: 'traceability.type.requirement', color: 'text-purple-600 bg-purple-50' },
  rdtask: { icon: <Rocket size={14} />, labelKey: 'traceability.type.rdtask', color: 'text-green-600 bg-green-50' },
  qa: { icon: <Bug size={14} />, labelKey: 'traceability.type.qa', color: 'text-red-600 bg-red-50' },
  release: { icon: <Package size={14} />, labelKey: 'traceability.type.release', color: 'text-gray-600 bg-gray-50' },
};

const STATUS_COLORS: Record<string, string> = {
  Open: 'bg-blue-100 text-blue-700',
  'In Progress': 'bg-amber-100 text-amber-700',
  Resolved: 'bg-green-100 text-green-700',
  Closed: 'bg-gray-100 text-gray-600',
  Active: 'bg-green-100 text-green-700',
  Done: 'bg-green-100 text-green-700',
  Draft: 'bg-gray-100 text-gray-600',
};

const TraceabilityPanel: React.FC<TraceabilityPanelProps> = ({ entityType, entityId }) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [nodes, setNodes] = useState<TraceNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const graph = await api.getTraceGraph(entityType, entityId);
      setNodes(graph?.nodes || []);
    } catch {
      setNodes([]);
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 size={20} className="text-gray-400 animate-spin" />
      </div>
    );
  }

  if (nodes.length === 0) {
    return <div className="text-sm text-gray-400 py-4 text-center">{t('traceability.empty')}</div>;
  }

  const grouped: Record<string, TraceNode[]> = {};
  const typeOrder = ['customer', 'ticket', 'requirement', 'rdtask', 'qa', 'release'];
  for (const node of nodes) {
    if (!grouped[node.type]) grouped[node.type] = [];
    grouped[node.type].push(node);
  }

  const currentKey = `${entityType}:${entityId}`;

  return (
    <div className="space-y-3">
      {typeOrder.map((type) => {
        const items = grouped[type];
        if (!items || items.length === 0) return null;
        const raw = TYPE_CONFIG[type] || { icon: null, labelKey: type, color: 'text-gray-600 bg-gray-50' };
        const config = { ...raw, label: t(raw.labelKey) || type };
        const isCollapsed = collapsed[type] === true;

        return (
          <div key={type}>
            <button
              onClick={() => setCollapsed((prev) => ({ ...prev, [type]: !prev[type] }))}
              className="flex items-center gap-2 w-full text-left px-1 py-1"
            >
              {isCollapsed ? <ChevronRight size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold ${config.color}`}>
                {config.icon}
                {config.label} ({items.length})
              </span>
            </button>
            {!isCollapsed && (
              <div className="ml-6 mt-1 space-y-1">
                {items.map((node) => {
                  const isCurrent = currentKey === `${node.type}:${node.id}`;
                  return (
                    <div
                      key={`${node.type}:${node.id}`}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm cursor-pointer transition-colors ${
                        isCurrent ? 'bg-blue-50 ring-1 ring-blue-200' : 'hover:bg-gray-50'
                      }`}
                      onClick={() => node.url && navigate(node.url)}
                    >
                      <span className="truncate text-gray-800">{node.title || node.id}</span>
                      {node.status && (
                        <span className={`ml-2 shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium ${STATUS_COLORS[node.status] || 'bg-gray-100 text-gray-600'}`}>
                          {node.status}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default TraceabilityPanel;
