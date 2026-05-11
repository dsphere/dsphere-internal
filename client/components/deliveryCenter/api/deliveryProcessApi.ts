import { api } from '@/services/api';

async function unwrap<T>(response: any): Promise<T> {
  if (response && typeof response.json === 'function') {
    const data = await response.json();
    if (data && data.code === 0 && 'data' in data) {
      return data.data;
    }
    return data;
  }
  if (response && response.code === 0 && 'data' in response) {
    return response.data;
  }
  return response;
}

export interface StageTimestamp {
  enteredAt: string | null;
  completedAt: string | null;
}

export interface StageChecklistItem {
  id: number;
  text: string;
  completed: boolean;
  isRequired?: boolean;
}

export interface Attachment {
  id: number;
  name: string;
  filePath: string;
  fileType?: string;
  fileSize?: number;
  note?: string;
  createdAt: string;
  template_id?: number | null;
  is_from_template?: boolean;
  stage?: string;
}

export interface ChecklistTemplate {
  id: number;
  stage: string;
  title: string;
  isRequired: boolean;
  sortOrder: number;
}

export interface RichTextTemplate {
  id: number;
  tenant_id: string | null;
  stage: string;
  sort_order: number;
  title: string;
  is_required: boolean;
  placeholder: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentTemplate {
  id: number;
  tenant_id: string | null;
  stage: string;
  sort_order: number;
  title: string;
  is_required: boolean;
  allowed_extensions: string;
  max_file_count: number;
  created_at: string;
  updated_at: string;
}

export interface MissingArtifact {
  type: 'rich_text' | 'document';
  id: number;
  title: string;
}

export interface StageArtifact {
  outputs: Record<string, { content: string; template_id: number | null; is_from_template: boolean }>;
  attachments: Array<{
    id: number;
    name: string;
    file_path: string;
    file_type: string;
    template_id: number | null;
    is_from_template: boolean;
  }>;
}

export interface Transition {
  id: number;
  fromStage: string;
  toStage: string;
  createdAt: string;
  createdBy: string;
  note?: string;
}

export interface DeliveryPhaseFull {
  currentStage: string;
  stages: Record<string, StageTimestamp>;
  outputs: Record<string, Record<string, string>>;
  checklists: Record<string, StageChecklistItem[]>;
  transitions: Transition[];
  attachments: Record<string, Attachment[]>;
}

export const deliveryProcessApi = {
  getDeliveryPhase: (projectId: number) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase`).then(unwrap<DeliveryPhaseFull>),

  updateStageOutput: (projectId: number, stage: string, data: { template_id?: number | null; content: string }) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase/output`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage, ...data }),
    }).then(unwrap<any>),

  updateChecklist: (projectId: number, stage: string, items: StageChecklistItem[], deleteId?: number) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase/checklist`, {
      method: 'PUT',
      body: JSON.stringify({ stage, items, deleteId }),
    }).then(unwrap<any>),

  advanceStage: (projectId: number, toStage: string, note?: string) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase/advance`, {
      method: 'POST',
      body: JSON.stringify({ toStage, note }),
    }).then(unwrap<any>),

  completePhase: (projectId: number) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase/complete`, {
      method: 'POST',
    }).then(unwrap<any>),

  exportMarkdown: (projectId: number, stage?: string) => {
    const params = stage ? `?format=markdown&stage=${encodeURIComponent(stage)}` : '?format=markdown';
    return api.request(`/delivery-center/projects/${projectId}/delivery-phase/export${params}`, {
      method: 'GET',
    }).then((res: any) => {
      if (typeof res === 'string') return res;
      if (res?.data && typeof res.data === 'string') return res.data;
      return res;
    });
  },

  getTransitions: (projectId: number, limit = 50, offset = 0) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase/transitions?limit=${limit}&offset=${offset}`).then(unwrap<any>),

  addAttachment: (projectId: number, stage: string, formData: FormData) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase/attachment`, {
      method: 'POST',
      body: formData,
    }).then(unwrap<any>),

  deleteAttachment: (projectId: number, attachmentId: number) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase/attachment/${attachmentId}`, {
      method: 'DELETE',
    }).then(unwrap<any>),

  getAttachmentUrl: (projectId: number, attachmentId: number) =>
    api.request(`/delivery-center/projects/${projectId}/delivery-phase/attachments/${attachmentId}/url`).then(unwrap<any>),

  getChecklistTemplates: () =>
    api.request('/delivery-center/projects/0/delivery-phase/checklist-templates').then(unwrap<ChecklistTemplate[]>),

  createChecklistTemplate: (payload: Partial<ChecklistTemplate>) =>
    api.request('/delivery-center/projects/0/delivery-phase/checklist-templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then(unwrap<ChecklistTemplate>),

  updateChecklistTemplate: (templateId: number, payload: Partial<ChecklistTemplate>) =>
    api.request(`/delivery-center/projects/0/delivery-phase/checklist-templates/${templateId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }).then(unwrap<ChecklistTemplate>),

  deleteChecklistTemplate: (templateId: number) =>
    api.request(`/delivery-center/projects/0/delivery-phase/checklist-templates/${templateId}`, {
      method: 'DELETE',
    }).then(unwrap<any>),

  // Template CRUD
  getPhaseTemplates: async (stage?: string): Promise<{ richTexts: RichTextTemplate[]; documents: DocumentTemplate[] }> => {
    const params = stage ? `?stage=${encodeURIComponent(stage)}` : '';
    const resp = await fetch(`/api/delivery-center/delivery-phase/templates${params}`);
    return await unwrap(resp);
  },

  createRichTextTemplate: async (payload: Partial<RichTextTemplate>): Promise<RichTextTemplate> => {
    const resp = await fetch('/api/delivery-center/delivery-phase/templates/rich-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await unwrap(resp);
  },

  updateRichTextTemplate: async (id: number, payload: Partial<RichTextTemplate>): Promise<RichTextTemplate> => {
    const resp = await fetch(`/api/delivery-center/delivery-phase/templates/rich-text/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await unwrap(resp);
  },

  deleteRichTextTemplate: async (id: number): Promise<void> => {
    const resp = await fetch(`/api/delivery-center/delivery-phase/templates/rich-text/${id}`, { method: 'DELETE' });
    if (!resp.ok) throw new Error('DELETE_FAILED');
  },

  createDocumentTemplate: async (payload: Partial<DocumentTemplate>): Promise<DocumentTemplate> => {
    const resp = await fetch('/api/delivery-center/delivery-phase/templates/document', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await unwrap(resp);
  },

  updateDocumentTemplate: async (id: number, payload: Partial<DocumentTemplate>): Promise<DocumentTemplate> => {
    const resp = await fetch(`/api/delivery-center/delivery-phase/templates/document/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await unwrap(resp);
  },

  deleteDocumentTemplate: async (id: number): Promise<void> => {
    const resp = await fetch(`/api/delivery-center/delivery-phase/templates/document/${id}`, { method: 'DELETE' });
    if (!resp.ok) throw new Error('DELETE_FAILED');
  },
};
