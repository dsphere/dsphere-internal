/**
 * BPM API Client
 * 
 * Client functions for BPM definition management, validation, and simulation.
 */

import api from './apiClient';

// ============================================================
// Types
// ============================================================

export type BpmNodeType =
  | 'start'
  | 'end'
  | 'user_task'
  | 'role_task'
  | 'supervisor_task'
  | 'exclusive_gateway'
  | 'parallel_gateway'
  | 'inclusive_gateway'
  | 'timer_event'
  | 'escalation_event'
  | 'rework_loop'
  | 'delegate_task';

export type BpmEdgeType = 'sequence' | 'conditional' | 'default' | 'exception' | 'timer';

export interface BpmNode {
  id: string;
  type: BpmNodeType;
  label?: string;
  config?: Record<string, unknown>;
  position?: { x: number; y: number };
}

export interface BpmCondition {
  operator: string;
  field?: string;
  value?: unknown;
  conditions?: BpmCondition[];
}

export interface BpmEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  type: BpmEdgeType;
  condition?: BpmCondition;
  priority?: number;
  label?: string;
}

export interface BpmGraphJson {
  nodes: BpmNode[];
  edges: BpmEdge[];
}

export interface BpmDefinition {
  id: string;
  tenant_id: string;
  flow_key: string;
  name: string;
  description?: string | null;
  graph_json: BpmGraphJson;
  metadata?: Record<string, unknown> | null;
  is_template: boolean;
  created_by_user_id?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  created_by?: {
    id: number;
    name: string;
    avatar_url?: string | null;
  } | null;
  versions?: BpmDefinitionVersion[];
}

export interface BpmDefinitionVersion {
  id: string;
  tenant_id: string;
  definition_id: string;
  version: number;
  graph_json: BpmGraphJson;
  validation_result?: {
    valid: boolean;
    errors: string[];
    warnings: string[];
  } | null;
  status: 'DRAFT' | 'PUBLISHED' | 'DEPRECATED' | 'ARCHIVED';
  is_active: boolean;
  published_by_user_id?: number | null;
  published_at?: string | null;
  deprecated_at?: string | null;
  created_at?: string | null;
  published_by?: {
    id: number;
    name: string;
    avatar_url?: string | null;
  } | null;
}

export interface BpmValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface BpmSimulationResult {
  success: boolean;
  path: Array<{
    nodeId: string;
    nodeType?: string;
    label?: string;
    action?: string;
    evaluation?: unknown[];
  }>;
  nodeCount: number;
  edgeCount: number;
  error?: string;
}

export interface BpmVersionDiff {
  version1: { id: string; version: number };
  version2: { id: string; version: number };
  nodes: {
    added: BpmNode[];
    removed: BpmNode[];
    modified: Array<{ before: BpmNode; after: BpmNode }>;
  };
  edges: {
    added: BpmEdge[];
    removed: BpmEdge[];
    modified: Array<{ before: BpmEdge; after: BpmEdge }>;
  };
}

export interface BpmExecutionStatus {
  instance: unknown;
  activeTokens: unknown[];
  waitingTokens: unknown[];
  pendingTasks: unknown[];
  pendingTimers: unknown[];
  recentEvents: unknown[];
}

// ============================================================
// API Functions
// ============================================================

export const bpmApi = {
  // Definition CRUD
  async listDefinitions(params?: { flowKey?: string; isTemplate?: boolean; limit?: number; offset?: number }): Promise<{ definitions: BpmDefinition[]; total: number; limit: number; offset: number }> {
    const query = new URLSearchParams();
    if (params?.flowKey) query.set('flowKey', params.flowKey);
    if (params?.isTemplate !== undefined) query.set('isTemplate', String(params.isTemplate));
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.offset) query.set('offset', String(params.offset));
    const qs = query.toString();
    return api.request(`/approval-center/bpm/definitions${qs ? `?${qs}` : ''}`);
  },

  async getDefinition(id: string): Promise<{ data: BpmDefinition }> {
    return api.request(`/approval-center/bpm/definitions/${id}`);
  },

  async getDefinitionByFlowKey(flowKey: string): Promise<{ data: BpmDefinition }> {
    return api.request(`/approval-center/bpm/definitions/by-flow-key/${encodeURIComponent(flowKey)}`);
  },

  async createDefinition(data: {
    flowKey: string;
    name?: string;
    description?: string;
    graphJson?: BpmGraphJson;
    isTemplate?: boolean;
  }): Promise<{ data: BpmDefinition }> {
    return api.request('/approval-center/bpm/definitions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async updateDefinition(id: string, data: {
    name?: string;
    description?: string;
    graphJson?: BpmGraphJson;
    metadata?: Record<string, unknown>;
  }): Promise<{ data: BpmDefinition }> {
    return api.request(`/approval-center/bpm/definitions/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  },

  async deleteDefinition(id: string): Promise<{ success: boolean }> {
    return api.request(`/approval-center/bpm/definitions/${id}`, {
      method: 'DELETE'
    });
  },

  // Version management
  async listVersions(definitionId: string): Promise<{ data: BpmDefinitionVersion[] }> {
    return api.request(`/approval-center/bpm/definitions/${definitionId}/versions`);
  },

  async createVersion(definitionId: string, data?: { graphJson?: BpmGraphJson }): Promise<{ data: BpmDefinitionVersion }> {
    return api.request(`/approval-center/bpm/definitions/${definitionId}/versions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {})
    });
  },

  async publishVersion(versionId: string): Promise<{ data: BpmDefinitionVersion }> {
    return api.request(`/approval-center/bpm/versions/${versionId}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
  },

  async getActiveVersion(flowKey: string): Promise<{ data: BpmDefinitionVersion }> {
    return api.request(`/approval-center/bpm/active/${encodeURIComponent(flowKey)}`);
  },

  async compareVersions(version1: string, version2: string): Promise<BpmVersionDiff> {
    return api.request(`/approval-center/bpm/versions/compare?version1=${encodeURIComponent(version1)}&version2=${encodeURIComponent(version2)}`);
  },

  // Validation and simulation
  async validateGraph(graphJson: BpmGraphJson, flowKey?: string): Promise<BpmValidationResult> {
    return api.request('/approval-center/bpm/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ graphJson, flowKey })
    });
  },

  async simulate(graphJson: BpmGraphJson, context?: Record<string, unknown>): Promise<BpmSimulationResult> {
    return api.request('/approval-center/bpm/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ graphJson, context })
    });
  },

  // Instance execution
  async getExecutionStatus(instanceId: string): Promise<{ data: BpmExecutionStatus }> {
    return api.request(`/approval-center/bpm/instances/${instanceId}/execution-status`);
  },

  async getInstanceTimers(instanceId: string): Promise<{ data: unknown[] }> {
    return api.request(`/approval-center/bpm/instances/${instanceId}/timers`);
  }
};

export default bpmApi;
