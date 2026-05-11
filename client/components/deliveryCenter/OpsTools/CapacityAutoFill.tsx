import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useNotification } from '../../../contexts/useNotification';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';
import { Loader2 } from 'lucide-react';

interface Snapshot {
  id: number;
  customer_name?: string;
  created_at?: string;
}

interface Project {
  id: number;
  name: string;
}

export default function CapacityAutoFill() {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedSnapshot, setSelectedSnapshot] = useState<string>('');
  const [selectedProject, setSelectedProject] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const { showNotification } = useNotification();
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  useEffect(() => {
    loadSnapshots();
    loadProjects();
  }, [selectedProductLineId]);

  async function loadSnapshots() {
    try {
      const res = await api.request('/capacity-assessment/saved-snapshots', { params: { pageSize: 100 } });
      setSnapshots(res?.data?.items || []);
    } catch {
      // API not available, leave empty
    }
  }

  async function loadProjects() {
    if (!selectedProductLineId) {
      setProjects([]);
      return;
    }
    try {
      const allProjects = await api.getProjects();
      // Filter projects by product line - projects have product_line_ids as JSON array
      const filtered = (allProjects || []).filter((p: any) => {
        const plIds = p.product_line_ids || [];
        return plIds.includes(selectedProductLineId);
      });
      setProjects(filtered.slice(0, 100));
    } catch {
      setProjects([]);
    }
  }

  async function handleApply() {
    if (!selectedSnapshot || !selectedProject) {
      showNotification(t('deliveryCenter.ops.selectSnapshotHint'), 'warning');
      return;
    }
    setLoading(true);
    try {
      await deliveryCenterApi.applyCapacityToDeployment(Number(selectedSnapshot), selectedProject, selectedProductLineId);
      showNotification(t('deliveryCenter.ops.applySuccess'), 'success');
    } catch (e: any) {
      showNotification(e?.message || t('deliveryCenter.error'), 'error');
    } finally { setLoading(false); }
  }

  if (!selectedProductLineId) {
    return (
      <div className="text-gray-500 text-center py-8">
        {t('deliveryCenter.pleaseSelectProductLine')}
      </div>
    );
  }

  return (
    <div>
      <div className="text-sm text-gray-600 mb-4">
        {t('deliveryCenter.ops.autoFillHint')}
      </div>

      <div className="flex flex-wrap gap-4 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">{t('deliveryCenter.ops.capacitySnapshot')}</label>
          <select
            value={selectedSnapshot}
            onChange={(e) => setSelectedSnapshot(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-[280px]"
          >
            <option value="">{t('deliveryCenter.ops.selectSnapshot')}</option>
            {snapshots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.customer_name || t('deliveryCenter.ops.snapshot')} - {s.created_at?.split('T')[0] || ''}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">{t('deliveryCenter.ops.salesProject')}</label>
          <select
            value={selectedProject || ''}
            onChange={(e) => setSelectedProject(Number(e.target.value) || null)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-[280px]"
          >
            <option value="">{t('deliveryCenter.ops.selectProject')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <button
          onClick={handleApply}
          disabled={loading || !selectedSnapshot || !selectedProject}
          className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : null}
          {t('deliveryCenter.ops.apply')}
        </button>
      </div>
    </div>
  );
}
