import { useEffect, useState, useCallback, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { deliveryProcessApi } from '../api/deliveryProcessApi';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { DeliveryPhaseFull } from '../api/deliveryProcessApi';
import StageTimeline from './StageTimeline';
import StageDetail from './StageDetail';
import StageAuditLog from './StageAuditLog';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';

const STAGE_COLORS: Record<string, string> = {
  pre_poc: 'bg-gray-100 text-gray-600',
  poc: 'bg-blue-100 text-blue-700',
  pre_prod: 'bg-orange-100 text-orange-700',
  prod: 'bg-green-100 text-green-700',
  maintenance: 'bg-purple-100 text-purple-700'
};

interface ProjectInfo {
  id: number;
  name?: string;
  customer_name?: string;
  deployment_mode?: string;
  current_stage?: string;
}

interface DeliveryProcessTabsProps {
  projectId?: number;
}

export default function DeliveryProcessTabs(props: DeliveryProcessTabsProps) {
  const projectId = props.projectId;
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  const [phase, setPhase] = useState<DeliveryPhaseFull | null>(null);
  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewingStage, setViewingStage] = useState<string>('');
  const initializedRef = useRef(false);

  const loadData = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [phaseData, projectsData] = await Promise.all([
        deliveryProcessApi.getDeliveryPhase(Number(projectId)),
        selectedProductLineId ? deliveryCenterApi.getProjectList(selectedProductLineId) : [],
      ]);
      setPhase(phaseData);
      const found = (projectsData || []).find((p: any) => {
        const pId = typeof p.id === 'number' ? p.id : parseInt(p.id, 10);
        return pId === Number(projectId);
      });
      setProject(found || null);
      if (!initializedRef.current) {
        setViewingStage(phaseData.currentStage);
        initializedRef.current = true;
      }
    } catch {
      setPhase(null);
      setProject(null);
    } finally {
      setLoading(false);
    }
  }, [projectId, selectedProductLineId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  if (!phase) {
    return <div className="p-8 text-center">{t('deliveryCenter.deliveryProcess.phaseNotFound')}</div>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full text-left">
          <tbody>
            <tr className="border-b border-gray-100">
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50 w-[140px]">{t('deliveryCenter.project.customer')}</td>
              <td className="px-4 py-3 text-sm text-gray-800">{project?.customer_name || '-'}</td>
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50 w-[140px]">{t('deliveryCenter.project.projectName')}</td>
              <td className="px-4 py-3 text-sm text-gray-800">{project?.name || '-'}</td>
            </tr>
            <tr>
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50">{t('deliveryCenter.project.status')}</td>
              <td className="px-4 py-3">
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${STAGE_COLORS[phase.currentStage] || 'bg-gray-100 text-gray-600'}`}>
                  {t(`deliveryCenter.stage.${phase.currentStage}`) || phase.currentStage}
                </span>
              </td>
              <td className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide bg-gray-50">{t('deliveryCenter.project.deliveryMode')}</td>
              <td className="px-4 py-3 text-sm text-gray-800">{project?.deployment_mode || '-'}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <StageTimeline
        currentStage={phase.currentStage}
        stages={phase.stages}
        onSelectStage={setViewingStage}
      />

      {viewingStage && (
        <StageDetail
          projectId={Number(projectId)}
          phase={phase}
          viewingStage={viewingStage}
          onRefresh={loadData}
        />
      )}

      <StageAuditLog transitions={phase.transitions} />
    </div>
  );
}
