import { useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, RefreshCw, Eye, Loader2, Settings, X } from 'lucide-react';
import { api } from '@/services/api';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import StandardCardList from '../../uicontrols/StandardCardList';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';
import DeliveryPhaseChecklistTemplates from '../DeliveryPhaseChecklistTemplates';
import StandardDrawer from '../../uicontrols/StandardDrawer';

interface Customer {
  id: string;
  companyName?: string;
  shortName?: string;
  logo?: string;
}

interface Project {
  id: number;
  name: string;
  current_stage?: string;
  deployment_mode?: string;
  customer_name?: string;
  customer_logo?: string;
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

export default function CustomerDeliveryView() {
  const { customerId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  const productLineId = searchParams.get('productLineId') || selectedProductLineId;

  // Get first projectId for template API calls (templates are tenant-scoped)
  const templateProjectId = projects.length > 0 ? String(projects[0].id) : '';

  useEffect(() => {
    loadData();
  }, [customerId, productLineId]);

  async function loadData() {
    setLoading(true);
    try {
      if (customerId) {
        const [customerData, projectsData] = await Promise.all([
          api.getCustomerById(customerId).catch(() => null),
          api.getProjectsByCustomer(customerId).catch(() => []),
        ]);
        setCustomer(customerData);
        setProjects(projectsData || []);
      } else {
        const projectsData = await deliveryCenterApi.getProjectList(productLineId).catch(() => []);
        setProjects(Array.isArray(projectsData) ? projectsData : []);
        setCustomer(null);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <StandardCardList
      title={t('deliveryCenter.nav.customers')}
      titleIcon={<Building2 size={22} className="text-indigo-600" />}
    >
      <div className="h-full flex flex-col">
        {/* Toolbar */}
        <div className="flex items-center justify-end px-6 py-4 border-b border-gray-100 bg-white gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            disabled={!templateProjectId}
            className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-50"
            title={t('deliveryCenter.nav.checklistTemplates') || '交付项设置'}
          >
            <Settings size={16} />
            {t('deliveryCenter.nav.checklistTemplates') || '交付项设置'}
          </button>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            {t('deliveryCenter.license.refresh')}
          </button>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto">
          {loading && projects.length === 0 ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 size={32} className="animate-spin text-gray-400" />
            </div>
          ) : projects.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-gray-500">
              {t('deliveryCenter.customer.noProjectData')}
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                  {!customer && <th className="px-6 py-4 font-medium">{t('deliveryCenter.customer.customer')}</th>}
                  <th className="px-6 py-4 font-medium">{t('deliveryCenter.customer.projectName')}</th>
                  <th className="px-6 py-4 font-medium">{t('deliveryCenter.customer.deliveryStage')}</th>
                  <th className="px-6 py-4 font-medium">{t('deliveryCenter.customer.deliveryMode')}</th>
                  <th className="px-6 py-4 font-medium text-right">{t('deliveryCenter.customer.action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {projects.map((project) => (
                  <tr
                    key={project.id}
                    className="h-[72px] hover:bg-blue-50/30 transition-colors group cursor-pointer"
                    onClick={() => navigate(`/delivery-center/projects/${project.id}${productLineId ? `?productLineId=${productLineId}&tab=delivery-process` : '?tab=delivery-process'}`)}
                  >
                    {!customer && (
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Building2 size={18} className="text-gray-400" />
                          <span className="font-medium text-gray-900">{project.customer_name || '-'}</span>
                        </div>
                      </td>
                    )}
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {project.name || '-'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${STAGE_COLORS[project.current_stage || ''] || 'bg-gray-100 text-gray-600'}`}>
                        {t(STAGE_LABEL_KEYS[project.current_stage || ''] || '') || project.current_stage || '-'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {project.deployment_mode || '-'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100"
                          title={t('deliveryCenter.customer.viewDetail')}
                          onClick={() => navigate(`/delivery-center/projects/${project.id}${productLineId ? `?productLineId=${productLineId}&tab=delivery-process` : '?tab=delivery-process'}`)}
                        >
                          <Eye size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <StandardDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={t('deliveryCenter.nav.checklistTemplates') || '交付项设置'}
        widthClass="WideDrawerWidth"
      >
        {templateProjectId ? (
          <DeliveryPhaseChecklistTemplates projectId={templateProjectId} />
        ) : (
          <div className="flex items-center justify-center h-64 text-gray-500">
            {t('deliveryCenter.checklistTemplates.noProject') || '无可用项目，请先创建销售项目'}
          </div>
        )}
      </StandardDrawer>
    </StandardCardList>
  );
}
