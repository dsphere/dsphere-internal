import { useEffect, useState } from 'react';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { deliveryProcessApi } from '../api/deliveryProcessApi';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';

interface Project {
  id: number;
  name?: string;
  current_stage?: string;
  deployment_mode?: string;
  customer_name?: string;
  customer_logo?: string;
  created_at?: string;
}

const STAGE_LABEL_KEYS: Record<string, string> = {
  pre_poc: 'deliveryCenter.stage.pre_poc',
  poc: 'deliveryCenter.stage.poc',
  pre_prod: 'deliveryCenter.stage.pre_prod',
  prod: 'deliveryCenter.stage.prod',
  maintenance: 'deliveryCenter.stage.maintenance',
};

const STAGE_COLORS: Record<string, string> = {
  pre_poc: 'bg-gray-100 text-gray-600',
  poc: 'bg-blue-100 text-blue-700',
  pre_prod: 'bg-orange-100 text-orange-700',
  prod: 'bg-green-100 text-green-700',
  maintenance: 'bg-purple-100 text-purple-700'
};

export default function OverviewTab({ projectId }: { projectId: number }) {
  const [project, setProject] = useState<Project | null>(null);
  const [phaseOutput, setPhaseOutput] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  useEffect(() => {
    loadProject();
  }, [projectId, selectedProductLineId]);

  async function loadProject() {
    if (!selectedProductLineId) {
      setProject(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const projects = await deliveryCenterApi.getProjectList(selectedProductLineId);
      const found = (projects || []).find((p: any) => {
        const pId = typeof p.id === 'number' ? p.id : parseInt(p.id, 10);
        return pId === Number(projectId);
      });
      setProject(found || null);

      try {
        const phase = await deliveryProcessApi.getDeliveryPhase(Number(projectId));
        const currentStage = phase?.currentStage || found?.current_stage || '';
        if (currentStage && phase?.outputs?.[currentStage]?.markdown_doc) {
          setPhaseOutput(phase.outputs[currentStage].markdown_doc);
        }
      } catch {
        // Phase not available yet
      }
    } catch (e) {
      console.error('Failed to load project', e);
    } finally {
      setLoading(false);
    }
  }

  const getStageLabel = (stage: string) => {
    const key = STAGE_LABEL_KEYS[stage];
    if (!key) return stage;
    return t(key);
  };

  if (!selectedProductLineId) {
    return <div className="text-gray-500">{t('deliveryCenter.pleaseSelectProductLine')}</div>;
  }

  if (loading) return <div className="text-gray-500">{t('deliveryCenter.loading')}</div>;
  if (!project) return <div className="text-gray-500">{t('deliveryCenter.noPermission')}</div>;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full text-left">
          <tbody>
            <tr className="border-b border-gray-100">
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50 w-[180px]">{t('deliveryCenter.project.status')}</td>
              <td className="px-4 py-3">
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${STAGE_COLORS[project.current_stage || ''] || 'bg-gray-100 text-gray-600'}`}>
                  {getStageLabel(project.current_stage || '') || project.current_stage || '-'}
                </span>
              </td>
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50 w-[180px]">{t('deliveryCenter.project.deliveryMode')}</td>
              <td className="px-4 py-3 text-sm text-gray-800">{project.deployment_mode || '-'}</td>
            </tr>
            <tr className="border-b border-gray-100">
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50">{t('deliveryCenter.project.customer')}</td>
              <td className="px-4 py-3 text-sm text-gray-800">{project.customer_name || '-'}</td>
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50">{t('deliveryCenter.project.projectName')}</td>
              <td className="px-4 py-3 text-sm text-gray-800">{project.name || '-'}</td>
            </tr>
            <tr>
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50">{t('deliveryCenter.project.createdAt')}</td>
              <td className="px-4 py-3 text-sm text-gray-800">
                {project.created_at ? new Date(project.created_at).toLocaleDateString() : '-'}
              </td>
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50">{t('deliveryCenter.project.currentStage')}</td>
              <td className="px-4 py-3 text-sm text-gray-800">
                {getStageLabel(project.current_stage || '') || project.current_stage || '-'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {phaseOutput && (
        <div>
          <div className="font-semibold mb-3">{t('deliveryCenter.project.deliveryNotes')}</div>
          <div className="bg-white rounded-lg border border-gray-200 p-4 whitespace-pre-wrap text-sm text-gray-700 max-h-[300px] overflow-y-auto">
            {phaseOutput}
          </div>
        </div>
      )}
    </div>
  );
}
