import React, { useEffect, useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight, Edit2, Check, X, GripVertical } from 'lucide-react';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle } from '../../uicontrols/StandardDrawer';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { exportTemplateToPdf, exportTemplateToWord } from './utils/templateExporter';
import { useLanguage } from '../../../contexts/useLanguage';
import { DndContext, closestCenter } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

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
  isSystem: boolean;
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

interface DeploymentTemplateFormData {
  name: string;
  environment?: string;
  user_range?: string;
  middleware?: string;
  modules?: Module[];
}

interface DeploymentTemplateEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  template?: DeploymentTemplateFormData & { id?: number } | null;
}

export default function DeploymentTemplateEditor({ isOpen, onClose, onSaved, template }: DeploymentTemplateEditorProps) {
  const { t } = useLanguage();
  const editing = !!template?.id;

  const [activeTab, setActiveTab] = useState(MODULE_KEYS[0].key);
  const [name, setName] = useState('');
  const [environment, setEnvironment] = useState('');
  const [userRange, setUserRange] = useState('');
  const [middleware, setMiddleware] = useState('');
  const [modules, setModules] = useState<Module[]>([]);
  const [saving, setSaving] = useState(false);
  const [exportModuleKey, setExportModuleKey] = useState<string | null>(null);

  const [resourceTypes, setResourceTypes] = useState<ResourceType[]>([]);
  const [addingResourceTypeId, setAddingResourceTypeId] = useState<string | null>(null);
  const [editingResourceId, setEditingResourceId] = useState<string | null>(null);
  const [pendingResource, setPendingResource] = useState<{ resourceTypeId: string; fields: Record<string, string | number> } | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadResourceTypes();
      if (template) {
        setName(template.name || '');
        setEnvironment(template.environment || '');
        setUserRange(template.user_range || '');
        setMiddleware(template.middleware || '');
        setModules(template.modules || []);
      } else {
        setName('');
        setEnvironment('');
        setUserRange('');
        setMiddleware('');
        setModules(MODULE_KEYS.map(m => ({ moduleKey: m.key, resourceItems: [], description: '' })));
      }
    }
  }, [isOpen, template]);

  async function loadResourceTypes() {
    try {
      const data = await deliveryCenterApi.getResourceTypes();
      setResourceTypes(Array.isArray(data) ? data : []);
    } catch {
      setResourceTypes([]);
    }
  }

  const getResourceTypeById = (id: string) => resourceTypes.find(rt => rt.id === id);

  // Filter resource types by current tab's category
  const getResourceTypesForCurrentTab = () => {
    return resourceTypes.filter(rt => !rt.category || rt.category === activeTab);
  };

  const getCurrentModule = () => modules.find(m => m.moduleKey === activeTab) || { moduleKey: activeTab, resourceItems: [], description: '' };

  const updateCurrentModule = (updated: Module) => {
    setModules(prev => {
      const existing = prev.find(m => m.moduleKey === activeTab);
      if (existing) {
        return prev.map(m => m.moduleKey === activeTab ? updated : m);
      }
      return [...prev, updated];
    });
  };

  const handleAddResourceClick = () => {
    const filteredTypes = getResourceTypesForCurrentTab();
    if (filteredTypes.length > 0) {
      setAddingResourceTypeId(filteredTypes[0].id);
      setPendingResource({ resourceTypeId: filteredTypes[0].id, fields: {} });
    }
  };

  const handleResourceTypeSelect = (resourceTypeId: string) => {
    const rt = getResourceTypeById(resourceTypeId);
    if (rt) {
      const initialFields: Record<string, string | number> = {};
      rt.fields.forEach(f => { initialFields[f.name] = ''; });
      setAddingResourceTypeId(resourceTypeId);
      setPendingResource({ resourceTypeId, fields: initialFields });
    }
  };

  const handlePendingFieldChange = (fieldName: string, value: string | number) => {
    if (pendingResource) {
      setPendingResource({ ...pendingResource, fields: { ...pendingResource.fields, [fieldName]: value } });
    }
  };

  const handleConfirmAddResource = () => {
    if (!pendingResource) return;
    const newItem: ResourceItem = {
      id: `new-${Date.now()}`,
      resourceTypeId: pendingResource.resourceTypeId,
      fields: pendingResource.fields,
    };
    const current = getCurrentModule();
    updateCurrentModule({ ...current, resourceItems: [...current.resourceItems, newItem] });
    setAddingResourceTypeId(null);
    setPendingResource(null);
  };

  const handleCancelAddResource = () => {
    setAddingResourceTypeId(null);
    setPendingResource(null);
  };

  const handleEditResource = (resourceItem: ResourceItem) => {
    setEditingResourceId(resourceItem.id);
  };

  const handleFieldChange = (resourceItem: ResourceItem, fieldName: string, value: string | number) => {
    const current = getCurrentModule();
    const updated = current.resourceItems.map(ri =>
      ri.id === resourceItem.id ? { ...ri, fields: { ...ri.fields, [fieldName]: value } } : ri
    );
    updateCurrentModule({ ...current, resourceItems: updated });
  };

  const handleConfirmEditResource = (resourceItem: ResourceItem) => {
    const current = getCurrentModule();
    const updated = current.resourceItems.map(ri =>
      ri.id === resourceItem.id ? resourceItem : ri
    );
    updateCurrentModule({ ...current, resourceItems: updated });
    setEditingResourceId(null);
  };

  const handleCancelEditResource = () => {
    setEditingResourceId(null);
  };

  const handleDeleteResource = (resourceItemId: string) => {
    const current = getCurrentModule();
    updateCurrentModule({ ...current, resourceItems: current.resourceItems.filter(ri => ri.id !== resourceItemId) });
  };

  const handleDescriptionChange = (description: string) => {
    const current = getCurrentModule();
    updateCurrentModule({ ...current, description });
  };

  const handleDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setModules(prev => {
      return prev.map(m => {
        if (m.moduleKey !== activeTab) return m;
        const oldIndex = m.resourceItems.findIndex(r => r.id === active.id);
        const newIndex = m.resourceItems.findIndex(r => r.id === over.id);
        if (oldIndex === -1 || newIndex === -1) return m;
        const newItems = [...m.resourceItems];
        const [moved] = newItems.splice(oldIndex, 1);
        newItems.splice(newIndex, 0, moved);
        return { ...m, resourceItems: newItems };
      });
    });
  };

  interface SortableResourceItemProps {
    item: ResourceItem;
    onEdit: () => void;
    onDelete: () => void;
    isEditing: boolean;
  }

  function SortableResourceItem({ item, onEdit, onDelete, isEditing }: SortableResourceItemProps) {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging
    } = useSortable({ id: item.id });

    const style = {
      transform: CSS.Transform.toString(transform),
      transition,
      opacity: isDragging ? 0.5 : 1,
    };

    const rt = getResourceTypeById(item.resourceTypeId);

    return (
      <div ref={setNodeRef} style={style} className="border border-gray-200 rounded-lg overflow-hidden">
        {isEditing ? (
          // Edit mode - expanded fields form
          <div className="p-4 bg-gray-50">
            <div className="font-medium text-sm text-gray-700 mb-3">{rt?.name || '资源'}</div>
            <div className="grid grid-cols-2 gap-3">
              {rt?.fields.map(field => (
                <div key={field.name}>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    {field.name} {field.required && <span className="text-red-500">*</span>}
                  </label>
                  {renderFieldInput(field, item.fields[field.name], (v) => handleFieldChange(item, field.name, v))}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={handleCancelEditResource}
                className="px-4 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-100"
              >
                取消
              </button>
              <button
                onClick={() => handleConfirmEditResource(item)}
                className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                确认
              </button>
            </div>
          </div>
        ) : (
          // View mode - collapsed summary
          <div className="p-3 bg-white hover:bg-gray-50 transition-colors">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span {...attributes} {...listeners} className="cursor-grab text-gray-400 hover:text-gray-600">
                  <GripVertical size={14} />
                </span>
                <span className="font-medium text-sm text-gray-800">{rt?.name || '未知资源'}</span>
                <div className="flex gap-1">
                  <button
                    onClick={onEdit}
                    className="p-1 text-gray-400 hover:text-blue-600 transition-colors"
                    title="编辑"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('确认删除此资源项？')) onDelete();
                    }}
                    className="p-1 text-gray-400 hover:text-red-600 transition-colors"
                    title="删除"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
              {rt?.fields.slice(0, 3).map(field => (
                <span key={field.name}>
                  {field.name}: {String(item.fields[field.name] || '-')}
                </span>
              ))}
              {(rt?.fields.length || 0) > 3 && (
                <span className="text-gray-400">+{(rt?.fields.length || 0) - 3} 更多</span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const data = {
        name: name.trim(),
        environment,
        user_range: userRange,
        middleware,
        modules,
      };
      if (editing && template?.id) {
        await deliveryCenterApi.updateDeploymentTemplate(template.id, data);
      } else {
        await deliveryCenterApi.createDeploymentTemplate(data);
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const renderFieldInput = (field: FieldDef, value: any, onChange: (v: any) => void) => {
    if (field.type === 'text') {
      return (
        <input
          value={value || ''}
          onChange={e => onChange(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      );
    }
    if (field.type === 'number') {
      return (
        <input
          type="number"
          value={value || ''}
          onChange={e => onChange(Number(e.target.value))}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      );
    }
    if (field.type === 'enum') {
      return (
        <select
          value={value || ''}
          onChange={e => onChange(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">请选择</option>
          {field.enumValues?.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
      );
    }
    if (field.type === 'description') {
      return (
        <textarea
          value={value || ''}
          onChange={e => onChange(e.target.value)}
          rows={2}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      );
    }
    return null;
  };

  const currentModule = getCurrentModule();

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={editing ? '编辑部署模板' : '新建部署模板'}
      widthClass="max-w-3xl"
      headerIcon={<X size={20} />}
      headerTabItems={MODULE_KEYS.map(m => ({
        id: m.key,
        label: m.label,
        isActive: activeTab === m.key,
        onClick: () => setActiveTab(m.key),
      }))}
      footer={
        <div className="flex justify-end gap-3 items-center w-full">
          <div className="flex items-center gap-2 mr-auto">
            <select
              value={exportModuleKey || ''}
              onChange={e => setExportModuleKey(e.target.value || null)}
              className="px-2 py-1 border border-gray-300 rounded text-sm"
            >
              <option value="">全部模块</option>
              {MODULE_KEYS.map(m => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </div>
          <button
            onClick={() => {
              const data = exportModuleKey
                ? { name, environment, user_range: userRange, middleware, modules: modules.filter(m => m.moduleKey === exportModuleKey) }
                : { name, environment, user_range: userRange, middleware, modules };
              exportTemplateToPdf(data, resourceTypes);
            }}
            className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-100"
          >
            导出 PDF
          </button>
          <button
            onClick={() => {
              const data = exportModuleKey
                ? { name, environment, user_range: userRange, middleware, modules: modules.filter(m => m.moduleKey === exportModuleKey) }
                : { name, environment, user_range: userRange, middleware, modules };
              exportTemplateToWord(data, resourceTypes);
            }}
            className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-100"
          >
            导出 Word
          </button>
          <button
            onClick={onClose}
            className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !name.trim()}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存'}
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Basic Info */}
        <StandardDrawerFormCard>
          <StandardDrawerFormCardTitle>基本信息</StandardDrawerFormCardTitle>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                模板名称 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="请输入模板名称"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">环境</label>
              <select
                value={environment}
                onChange={e => setEnvironment(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">{t('deliveryCenter.checklist.filterAll')}</option>
                <option value="PRE">{t('deliveryCenter.checklist.envPRE')}</option>
                <option value="PROD">{t('deliveryCenter.checklist.envPROD')}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">用户范围</label>
              <input
                type="text"
                value={userRange}
                onChange={e => setUserRange(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="请输入用户范围"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">中间件</label>
              <input
                type="text"
                value={middleware}
                onChange={e => setMiddleware(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="请输入中间件"
              />
            </div>
          </div>
        </StandardDrawerFormCard>

        {/* Module Content */}
        <StandardDrawerFormCard>
          <StandardDrawerFormCardTitle>
            {MODULE_KEYS.find(m => m.key === activeTab)?.label || '模块内容'}
          </StandardDrawerFormCardTitle>

          {/* Resource List */}
          <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={currentModule.resourceItems.map(r => r.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-3">
                {currentModule.resourceItems.length === 0 && !addingResourceTypeId ? (
                  getResourceTypesForCurrentTab().length === 0 ? (
                    <div className="text-center text-gray-400 text-sm py-6">
                      当前模块暂无资源类型，请先在资源类型管理中添加
                    </div>
                  ) : (
                    <div className="text-center text-gray-400 text-sm py-6">暂无可用资源，请点击下方添加</div>
                  )
                ) : (
                  currentModule.resourceItems.map(resourceItem => (
                    <SortableResourceItem
                      key={resourceItem.id}
                      item={resourceItem}
                      onEdit={() => handleEditResource(resourceItem)}
                      onDelete={() => handleDeleteResource(resourceItem.id)}
                      isEditing={editingResourceId === resourceItem.id}
                    />
                  ))
                )}

            {/* Adding new resource */}
            {addingResourceTypeId && pendingResource && (
              <div className="border border-blue-200 rounded-lg overflow-hidden bg-blue-50">
                <div className="p-4">
                  <div className="mb-3">
                    <label className="block text-xs font-medium text-gray-600 mb-1">资源类型</label>
                    <select
                      value={addingResourceTypeId}
                      onChange={e => handleResourceTypeSelect(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    >
                      {getResourceTypesForCurrentTab().map(rt => (
                        <option key={rt.id} value={rt.id}>{rt.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {getResourceTypeById(addingResourceTypeId)?.fields.map(field => (
                      <div key={field.name}>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          {field.name} {field.required && <span className="text-red-500">*</span>}
                        </label>
                        {renderFieldInput(field, pendingResource.fields[field.name], (v) => handlePendingFieldChange(field.name, v))}
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2 mt-4">
                    <button
                      onClick={handleCancelAddResource}
                      className="px-4 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-100 bg-white"
                    >
                      取消
                    </button>
                    <button
                      onClick={handleConfirmAddResource}
                      className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                    >
                      确认
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Add Resource Button */}
            {!addingResourceTypeId && (
              <button
                onClick={handleAddResourceClick}
                className="w-full py-2 border-2 border-dashed border-gray-300 rounded-lg text-sm text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors flex items-center justify-center gap-2"
              >
                <Plus size={16} />
                添加资源
              </button>
            )}
              </div>
            </SortableContext>
          </DndContext>

          {/* Module Description at bottom */}
          <div className="mt-4 pt-4 border-t border-gray-100">
            <label className="text-xs font-medium text-gray-500 block mb-1">模块描述</label>
            <textarea
              value={currentModule.description || ''}
              onChange={e => handleDescriptionChange(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              placeholder="填写模块说明..."
            />
          </div>
        </StandardDrawerFormCard>
      </div>
    </StandardDrawer>
  );
}
