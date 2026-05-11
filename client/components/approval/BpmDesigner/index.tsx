/**
 * BPM Designer Page
 * 
 * Sophisticated visual BPM designer for creating and editing approval flow definitions.
 * Supports graph-based workflow modeling with validation, simulation, and versioning.
 */

import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, GitBranch, Save, Play, CheckCircle2, AlertTriangle, History, Loader2, Trash2 } from 'lucide-react';
import { useNotification } from '../../../contexts/useNotification';
import { useLanguage } from '../../../contexts/useLanguage';
import StandardSubPage from '../../uicontrols/StandardSubPage';
import api from '../../../services/api/apiClient';
import bpmApi, { BpmDefinition, BpmDefinitionVersion, BpmGraphJson, BpmValidationResult, BpmSimulationResult } from '../../../services/api/bpm';
import {
  BpmDesignerCanvas,
  BpmNodePalette,
  BpmPropertiesPanel,
  BpmValidationPanel,
  BpmSimulationPanel,
  BpmVersionHistoryDrawer,
  type ApprovalFlowModule
} from './components';
import type { SystemRole, SalesMember } from '../../../types';

type PanelTab = 'properties' | 'validation' | 'simulation';

const BpmDesigner: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { definitionId } = useParams<{ definitionId: string }>();
  const [searchParams] = useSearchParams();
  const isNew = searchParams.get('new') === '1';
  const flowKeyParam = searchParams.get('flowKey');
  
  const { showNotification } = useNotification();
  
  // State
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [definition, setDefinition] = useState<BpmDefinition | null>(null);
  const [graphJson, setGraphJson] = useState<BpmGraphJson>({ nodes: [], edges: [] });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<PanelTab>('properties');
  const [validation, setValidation] = useState<BpmValidationResult | null>(null);
  const [simulation, setSimulation] = useState<BpmSimulationResult | null>(null);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [flowKey, setFlowKey] = useState(flowKeyParam || '');
  const [roles, setRoles] = useState<SystemRole[]>([]);
  const [members, setMembers] = useState<SalesMember[]>([]);
  const [modules, setModules] = useState<ApprovalFlowModule[]>([]);
  const [usedFlowKeys, setUsedFlowKeys] = useState<string[]>([]);
  
  // Load roles, members, modules, and existing definitions for property panel
  useEffect(() => {
    const loadPanelData = async () => {
      try {
        const [rolesData, membersData, modulesRes, definitionsRes] = await Promise.all([
          api.getRoles().catch(() => []),
          api.getMembers().catch(() => []),
          api.common.listApprovalFlowModules().catch(() => ({ data: [] })),
          bpmApi.listDefinitions({ limit: 1000 }).catch(() => ({ definitions: [] }))
        ]);
        setRoles(rolesData);
        setMembers(membersData);
        const modulesData = (modulesRes as { data?: unknown })?.data;
        setModules(Array.isArray(modulesData) ? modulesData as ApprovalFlowModule[] : []);
        
        // Extract flow_keys from existing definitions (excluding current definition when editing)
        const existingFlowKeys = (definitionsRes.definitions || [])
          .filter(def => !definitionId || def.id !== definitionId)
          .map(def => def.flow_key)
          .filter((key): key is string => !!key);
        setUsedFlowKeys(existingFlowKeys);
      } catch {
        // Silently fail - these are optional for the UI
      }
    };
    void loadPanelData();
  }, [definitionId]);
  
  // Load definition
  useEffect(() => {
    if (isNew) {
      const initialGraph: BpmGraphJson = {
        nodes: [
          { id: 'start', type: 'start', label: 'Start', position: { x: 100, y: 200 } },
          { id: 'end', type: 'end', label: 'End', config: { resultStatus: 'APPROVED' }, position: { x: 500, y: 200 } }
        ],
        edges: [
          { id: 'start-to-end', sourceNodeId: 'start', targetNodeId: 'end', type: 'sequence' }
        ]
      };
      setGraphJson(initialGraph);
      setName(flowKeyParam ? `${flowKeyParam} Approval Flow` : 'New Approval Flow');
      setLoading(false);
      return;
    }
    
    if (!definitionId) return;
    
    const load = async () => {
      try {
        setLoading(true);
        const res = await bpmApi.getDefinition(definitionId);
        const def = res.data;
        setDefinition(def);
        setGraphJson(def.graph_json || { nodes: [], edges: [] });
        setName(def.name || '');
        setDescription(def.description || '');
        setFlowKey(def.flow_key || '');
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to load definition';
        showNotification(msg, 'error');
      } finally {
        setLoading(false);
      }
    };
    
    void load();
  }, [definitionId, isNew, flowKeyParam, showNotification]);
  
  // Validate on graph change
  useEffect(() => {
    const validate = async () => {
      if (graphJson.nodes.length === 0) {
        setValidation(null);
        return;
      }
      try {
        const result = await bpmApi.validateGraph(graphJson, flowKey);
        setValidation(result);
      } catch {
        setValidation(null);
      }
    };
    const timer = setTimeout(validate, 500);
    return () => clearTimeout(timer);
  }, [graphJson, flowKey]);
  
  // Save handler
  const handleSave = useCallback(async () => {
    try {
      setSaving(true);
      
      if (isNew || !definition) {
        if (!flowKey.trim()) {
          showNotification(t('bpmDesigner.flowKeyRequired') || 'Flow key is required', 'error');
          return;
        }
        const res = await bpmApi.createDefinition({
          flowKey: flowKey.trim(),
          name: name.trim() || flowKey.trim(),
          description: description.trim() || undefined,
          graphJson
        });
        setDefinition(res.data);
        showNotification(t('bpmDesigner.created') || 'Definition created', 'success');
        navigate(`/approval-center/bpm/designer/${res.data.id}`, { replace: true });
      } else {
        const res = await bpmApi.updateDefinition(definition.id, {
          name: name.trim() || undefined,
          description: description.trim() || undefined,
          graphJson
        });
        setDefinition(res.data);
        showNotification(t('bpmDesigner.saved') || 'Changes saved', 'success');
      }
      
      setHasUnsavedChanges(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to save';
      showNotification(msg, 'error');
    } finally {
      setSaving(false);
    }
  }, [isNew, definition, flowKey, name, description, graphJson, showNotification, t, navigate]);
  
  // Publish handler
  const handlePublish = useCallback(async () => {
    if (!definition) return;
    
    if (validation && !validation.valid) {
      showNotification(t('bpmDesigner.fixErrorsBeforePublish') || 'Fix validation errors before publishing', 'error');
      return;
    }
    
    try {
      setSaving(true);
      const versionRes = await bpmApi.createVersion(definition.id, { graphJson });
      await bpmApi.publishVersion(versionRes.data.id);
      showNotification(t('bpmDesigner.published') || 'Version published successfully', 'success');
      setHasUnsavedChanges(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to publish';
      showNotification(msg, 'error');
    } finally {
      setSaving(false);
    }
  }, [definition, graphJson, validation, showNotification, t]);
  
  // Run simulation
  const handleSimulate = useCallback(async () => {
    try {
      const result = await bpmApi.simulate(graphJson, {});
      setSimulation(result);
      setActivePanel('simulation');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Simulation failed';
      showNotification(msg, 'error');
    }
  }, [graphJson, showNotification]);
  
  // Graph change handler
  const handleGraphChange = useCallback((newGraph: BpmGraphJson) => {
    setGraphJson(newGraph);
    setHasUnsavedChanges(true);
  }, []);
  
  // Selected node/edge
  const selectedNode = useMemo(
    () => graphJson.nodes.find(n => n.id === selectedNodeId) || null,
    [graphJson.nodes, selectedNodeId]
  );
  
  const selectedEdge = useMemo(
    () => graphJson.edges.find(e => e.id === selectedEdgeId) || null,
    [graphJson.edges, selectedEdgeId]
  );
  
  const handleBack = useCallback(() => {
    if (hasUnsavedChanges) {
      if (!window.confirm(t('bpmDesigner.unsavedChangesConfirm') || 'You have unsaved changes. Are you sure you want to leave?')) {
        return;
      }
    }
    navigate('/approval-center?tab=definitions');
  }, [hasUnsavedChanges, navigate, t]);

  // Delete handler
  const handleDelete = useCallback(async () => {
    if (!definition) return;
    
    const confirmMsg = t('bpmDesigner.deleteConfirm') || `Are you sure you want to delete "${definition.name || definition.flow_key}"? This action cannot be undone.`;
    if (!window.confirm(confirmMsg)) {
      return;
    }
    
    try {
      setSaving(true);
      await bpmApi.deleteDefinition(definition.id);
      showNotification(t('bpmDesigner.deleted') || 'Definition deleted successfully', 'success');
      navigate('/approval-center?tab=definitions');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to delete';
      showNotification(msg, 'error');
    } finally {
      setSaving(false);
    }
  }, [definition, showNotification, t, navigate]);
  
  if (loading) {
    return (
      <div className="flex items-center justify-center h-full py-20">
        <Loader2 className="animate-spin mr-2" size={24} />
        <span className="text-gray-600">{t('common.loading') || 'Loading...'}</span>
      </div>
    );
  }
  
  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Header */}
      <div className="flex-shrink-0 bg-white border-b border-gray-200 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={handleBack} className="p-1.5 hover:bg-gray-100 rounded-lg">
              <ArrowLeft size={20} className="text-gray-600" />
            </button>
            <GitBranch size={22} className="text-indigo-600" />
            <div>
              <h1 className="text-lg font-semibold text-gray-900">
                {isNew ? (t('bpmDesigner.newTitle') || 'New Flow Definition') : name || flowKey}
              </h1>
              <p className="text-xs text-gray-500">
                {flowKey || (t('bpmDesigner.subtitle') || 'BPM Designer')}
                {hasUnsavedChanges && <span className="ml-2 text-amber-600">• Unsaved changes</span>}
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowVersionHistory(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 rounded-lg"
              disabled={isNew}
            >
              <History size={16} />
              {t('bpmDesigner.versions') || 'Versions'}
            </button>
            <button
              onClick={handleSimulate}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 rounded-lg"
            >
              <Play size={16} />
              {t('bpmDesigner.simulate') || 'Simulate'}
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg disabled:opacity-50"
            >
              <Save size={16} />
              {saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save')}
            </button>
            {!isNew && definition && (
              <>
                <button
                  onClick={handlePublish}
                  disabled={saving || (validation && !validation.valid)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-green-600 text-white hover:bg-green-700 rounded-lg disabled:opacity-50"
                >
                  <CheckCircle2 size={16} />
                  {t('bpmDesigner.publish') || 'Publish'}
                </button>
                <button
                  onClick={handleDelete}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50"
                >
                  <Trash2 size={16} />
                  {t('bpmDesigner.delete') || 'Delete'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      
      {/* Main content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Node Palette */}
        <div className="w-56 flex-shrink-0 bg-white border-r border-gray-200 overflow-y-auto">
          <BpmNodePalette />
        </div>
        
        {/* Center: Canvas */}
        <div className="flex-1 overflow-hidden">
          <BpmDesignerCanvas
            graphJson={graphJson}
            onGraphChange={handleGraphChange}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            onSelectNode={setSelectedNodeId}
            onSelectEdge={setSelectedEdgeId}
            validation={validation}
            simulation={simulation}
          />
        </div>
        
        {/* Right: Properties/Validation/Simulation Panel */}
        <div className="w-80 flex-shrink-0 bg-white border-l border-gray-200 flex flex-col overflow-hidden">
          {/* Panel tabs */}
          <div className="flex border-b border-gray-200">
            <button
              onClick={() => setActivePanel('properties')}
              className={`flex-1 px-3 py-2 text-sm font-medium ${
                activePanel === 'properties' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t('bpmDesigner.properties') || 'Properties'}
            </button>
            <button
              onClick={() => setActivePanel('validation')}
              className={`flex-1 px-3 py-2 text-sm font-medium flex items-center justify-center gap-1 ${
                activePanel === 'validation' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {validation && !validation.valid && <AlertTriangle size={14} className="text-red-500" />}
              {t('bpmDesigner.validation') || 'Validation'}
            </button>
            <button
              onClick={() => setActivePanel('simulation')}
              className={`flex-1 px-3 py-2 text-sm font-medium ${
                activePanel === 'simulation' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t('bpmDesigner.simulation') || 'Simulation'}
            </button>
          </div>
          
          {/* Panel content */}
          <div className="flex-1 overflow-y-auto p-4">
            {activePanel === 'properties' && (
              <BpmPropertiesPanel
                isNew={isNew}
                name={name}
                setName={setName}
                description={description}
                setDescription={setDescription}
                flowKey={flowKey}
                setFlowKey={isNew ? setFlowKey : undefined}
                selectedNode={selectedNode}
                selectedEdge={selectedEdge}
                graphJson={graphJson}
                onGraphChange={handleGraphChange}
                roles={roles}
                members={members}
                modules={modules}
                usedFlowKeys={usedFlowKeys}
              />
            )}
            {activePanel === 'validation' && (
              <BpmValidationPanel validation={validation} />
            )}
            {activePanel === 'simulation' && (
              <BpmSimulationPanel simulation={simulation} onRun={handleSimulate} />
            )}
          </div>
        </div>
      </div>
      
      {/* Version History Drawer */}
      {definition && (
        <BpmVersionHistoryDrawer
          isOpen={showVersionHistory}
          onClose={() => setShowVersionHistory(false)}
          definition={definition}
          currentGraphJson={graphJson}
          onLoadVersion={(version) => {
            setGraphJson(version.graph_json);
            setShowVersionHistory(false);
            setHasUnsavedChanges(true);
          }}
        />
      )}
    </div>
  );
};

export default BpmDesigner;
