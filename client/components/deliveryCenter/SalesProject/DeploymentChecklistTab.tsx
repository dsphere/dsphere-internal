import { useEffect, useState } from 'react';
import { CheckCircle2, Circle, ChevronDown, ChevronRight } from 'lucide-react';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';

const MODULE_KEYS = [
  { key: 'service-topology', label: '服务拓扑' },
  { key: 'server-resources', label: '服务端资源' },
  { key: 'server-os', label: '服务器OS' },
  { key: 'desktop-os', label: '桌面OS' },
  { key: 'deployment-method', label: '部署方式' },
];

interface FieldDef {
  name: string;
  type: 'text' | 'number' | 'enum' | 'description';
  enumValues?: string[];
  required: boolean;
}

interface ResourceType {
  id: string;
  name: string;
  fields: FieldDef[];
  category?: string;
}

interface ResourceItem {
  id: string;
  resourceTypeId: string;
  fields: Record<string, string | number>;
}

interface Module {
  moduleKey: string;
  resourceItems: ResourceItem[];
  description: string;
}

interface DeploymentTemplate {
  id: number;
  name: string;
  environment?: string;
  user_range?: string;
  middleware?: string;
  modules?: Module[];
}

interface CheckedState {
  [key: string]: boolean; // key is `${templateId}-${moduleKey}-${itemId}`
}

export default function DeploymentChecklistTab({ projectId }: { projectId: number }) {
  const [templates, setTemplates] = useState<DeploymentTemplate[]>([]);
  const [resourceTypes, setResourceTypes] = useState<ResourceType[]>([]);
  const [checkedState, setCheckedState] = useState<CheckedState>({});
  const [loading, setLoading] = useState(true);
  const [expandedTemplates, setExpandedTemplates] = useState<Set<number>>(new Set());
  const [activeModuleTabs, setActiveModuleTabs] = useState<Record<number, string>>({});
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  useEffect(() => {
    async function loadData() {
      if (!selectedProductLineId) {
        setTemplates([]);
        setResourceTypes([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [templateData, rtData] = await Promise.all([
          deliveryCenterApi.getDeploymentTemplates(selectedProductLineId),
          deliveryCenterApi.getResourceTypes(),
        ]);
        setTemplates(Array.isArray(templateData) ? templateData : []);
        setResourceTypes(Array.isArray(rtData) ? rtData : []);

        // Initialize active module tabs for each template
        const initialTabs: Record<number, string> = {};
        (Array.isArray(templateData) ? templateData : []).forEach((t: DeploymentTemplate) => {
          initialTabs[t.id] = MODULE_KEYS[0].key;
        });
        setActiveModuleTabs(initialTabs);
      } catch (e) {
        console.error('Failed to load deployment data', e);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [projectId, selectedProductLineId]);

  const getResourceTypeById = (id: string) => resourceTypes.find(rt => rt.id === id);

  const handleToggle = (templateId: number, moduleKey: string, itemId: string) => {
    const key = `${templateId}-${moduleKey}-${itemId}`;
    setCheckedState(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const isChecked = (templateId: number, moduleKey: string, itemId: string) => {
    return !!checkedState[`${templateId}-${moduleKey}-${itemId}`];
  };

  const toggleTemplate = (templateId: number) => {
    setExpandedTemplates(prev => {
      const next = new Set(prev);
      if (next.has(templateId)) {
        next.delete(templateId);
      } else {
        next.add(templateId);
      }
      return next;
    });
  };

  const getCompletedCount = (template: DeploymentTemplate) => {
    if (!template.modules) return 0;
    let completed = 0;
    template.modules.forEach(mod => {
      mod.resourceItems?.forEach(item => {
        if (isChecked(template.id, mod.moduleKey, item.id)) {
          completed++;
        }
      });
    });
    return completed;
  };

  const getTotalCount = (template: DeploymentTemplate) => {
    if (!template.modules) return 0;
    let total = 0;
    template.modules.forEach(mod => {
      total += mod.resourceItems?.length || 0;
    });
    return total;
  };

  if (!selectedProductLineId) {
    return <div className="text-gray-500">{t('deliveryCenter.pleaseSelectProductLine')}</div>;
  }

  if (loading) return <div className="text-gray-500">{t('deliveryCenter.loading')}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="font-semibold">{t('deliveryCenter.checklist.title')}</div>
      </div>

      {templates.length === 0 ? (
        <div className="text-gray-400 py-4">{t('deliveryCenter.checklist.empty')}</div>
      ) : (
        <div className="space-y-4">
          {templates.map(template => {
            const isExpanded = expandedTemplates.has(template.id);
            const totalCount = getTotalCount(template);
            const completedCount = getCompletedCount(template);
            const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
            const activeTab = activeModuleTabs[template.id] || MODULE_KEYS[0].key;

            return (
              <div key={template.id} className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                {/* Template Header */}
                <div
                  className="p-4 cursor-pointer hover:bg-gray-50 transition-colors"
                  onClick={() => toggleTemplate(template.id)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <button className="text-gray-400 hover:text-gray-600 transition-colors">
                        {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                      </button>
                      <div>
                        <div className="font-medium text-gray-800">{template.name}</div>
                        <div className="flex gap-2 mt-1">
                          {template.environment && (
                            <span className="px-2 py-0.5 text-xs rounded bg-gray-100 text-gray-600">
                              {template.environment}
                            </span>
                          )}
                          {template.user_range && (
                            <span className="px-2 py-0.5 text-xs rounded bg-blue-50 text-blue-600">
                              {template.user_range}
                            </span>
                          )}
                          {template.middleware && (
                            <span className="px-2 py-0.5 text-xs rounded bg-purple-50 text-purple-600">
                              {template.middleware}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-gray-500">
                        {completedCount}/{totalCount}
                      </span>
                      {totalCount > 0 && (
                        <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-green-500 rounded-full transition-all duration-300"
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Template Content - Expanded */}
                {isExpanded && (
                  <div className="border-t border-gray-100">
                    {/* Module Tabs */}
                    <div className="flex border-b border-gray-200 bg-gray-50">
                      {MODULE_KEYS.map(m => {
                        const module = template.modules?.find(mod => mod.moduleKey === m.key);
                        const hasItems = module?.resourceItems && module.resourceItems.length > 0;
                        return (
                          <button
                            key={m.key}
                            onClick={() => setActiveModuleTabs(prev => ({ ...prev, [template.id]: m.key }))}
                            className={`px-4 py-2 text-sm font-medium transition-colors ${
                              activeTab === m.key
                                ? 'text-blue-600 border-b-2 border-blue-600 bg-white'
                                : 'text-gray-500 hover:text-gray-700'
                            }`}
                          >
                            {m.label}
                            {hasItems && (
                              <span className="ml-1 text-xs text-gray-400">
                                ({module.resourceItems.length})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Module Content */}
                    <div className="p-4">
                      {(() => {
                        const currentModule = template.modules?.find(m => m.moduleKey === activeTab);
                        if (!currentModule || !currentModule.resourceItems || currentModule.resourceItems.length === 0) {
                          return (
                            <div className="text-center text-gray-400 text-sm py-6">
                              该模块暂无资源
                            </div>
                          );
                        }

                        return (
                          <div className="space-y-2">
                            {currentModule.resourceItems.map(item => {
                              const rt = getResourceTypeById(item.resourceTypeId);
                              const checked = isChecked(template.id, activeTab, item.id);

                              return (
                                <div
                                  key={item.id}
                                  className={`flex items-start gap-3 p-3 rounded-lg border transition-colors ${
                                    checked
                                      ? 'border-green-200 bg-green-50/50'
                                      : 'border-gray-200 bg-white hover:border-gray-300'
                                  }`}
                                >
                                  <button
                                    onClick={() => handleToggle(template.id, activeTab, item.id)}
                                    className="flex-shrink-0 mt-0.5 cursor-pointer hover:opacity-70 transition-opacity"
                                  >
                                    {checked ? (
                                      <CheckCircle2 size={20} className="text-green-600" />
                                    ) : (
                                      <Circle size={20} className="text-gray-300" />
                                    )}
                                  </button>
                                  <div className="flex-1 min-w-0">
                                    <div className={`font-medium ${checked ? 'text-gray-400' : 'text-gray-800'}`}>
                                      {rt?.name || '未知资源'}
                                    </div>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs text-gray-500">
                                      {rt?.fields.slice(0, 4).map(field => (
                                        <span key={field.name}>
                                          {field.name}: {String(item.fields?.[field.name] || '-')}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}

                      {/* Module Description */}
                      {template.modules?.find(m => m.moduleKey === activeTab)?.description && (
                        <div className="mt-4 pt-4 border-t border-gray-100">
                          <div className="text-xs text-gray-500 bg-gray-50 rounded p-2">
                            {template.modules.find(m => m.moduleKey === activeTab)?.description}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
