/**
 * knowledgeSources — REST client for the dsphere V1 Step 3 admin CRUD surface
 * (`/api/dsphere/knowledge/sources`).
 *
 * Server contract lives in
 *   server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.routes.js (routes)
 *   server/modules/dsphere_cli/orchestrator/knowledgeSources.crud.service.js  (service)
 *
 * Tenant rules (server-enforced):
 *   - LIST is strict tenant match and excludes dirty NULL-tenant rows.
 *   - CREATE / UPDATE / DELETE require write permission on the route.
 *   - tenant_id is required for persisted rows.
 *
 * Used from `client/components/technical/TechnicalKnowledgeSourcesTab.tsx`
 * (Technical Center → Knowledge Sources).
 */

import { ApiServiceBase } from './base';

export type KnowledgeSourceType = 'git' | 'lark' | 'internal_db' | 'mcp';
export type KnowledgeSourceScope = 'global' | 'workspace' | 'user';

export interface KnowledgeSourceConfig {
  /** Set when source_type === 'git'. */
  git_url?: string;
  /** Set when source_type === 'git'. Defaults to 'main' on the server. */
  branch?: string;
  /** Open shape for non-git source types. */
  [key: string]: unknown;
}

export interface KnowledgeSource {
  id: number;
  tenant_id: string | null;
  created_by_user_id?: number | null;
  created_by_name?: string | null;
  created_by_avatar_url?: string | null;
  name: string;
  source_type: KnowledgeSourceType;
  config_json: KnowledgeSourceConfig | null;
  sync_policy_json: Record<string, unknown> | null;
  scope: KnowledgeSourceScope;
  /** Server stores as 0/1; the list endpoint already filters is_active=1. */
  is_active: number;
  created_at?: string;
  updated_at?: string;
}

export interface ListKnowledgeSourcesResponse {
  data: KnowledgeSource[];
  total: number;
}

export interface UpsertKnowledgeSourceRequest {
  name: string;
  source_type: KnowledgeSourceType;
  /** Required when source_type === 'git'. */
  git_url?: string | null;
  /** Optional; server defaults to 'main' for git. */
  branch?: string | null;
  scope?: KnowledgeSourceScope;
  is_active?: boolean;
  /** Open shape for non-git rows; ignored server-side for git. */
  config_json?: KnowledgeSourceConfig | null;
  /** Optional tenant override for privileged callers. */
  tenant_id_override?: string | null;
}

export type PartialUpdateKnowledgeSourceRequest = Partial<UpsertKnowledgeSourceRequest>;

export interface DeleteKnowledgeSourceResponse {
  ok: true;
  id: number;
  is_active: 0;
}

export class KnowledgeSourcesApi {
  constructor(private base: ApiServiceBase) {}

  /** GET /dsphere/knowledge/sources — tri-state visible rows for caller. */
  async list(): Promise<ListKnowledgeSourcesResponse> {
    return this.base.request('/dsphere/knowledge/sources');
  }

  /** POST /dsphere/knowledge/sources — admin-only. */
  async create(payload: UpsertKnowledgeSourceRequest): Promise<KnowledgeSource> {
    return this.base.request('/dsphere/knowledge/sources', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /** PUT /dsphere/knowledge/sources/:id — admin-only, partial. */
  async update(
    id: number,
    payload: PartialUpdateKnowledgeSourceRequest,
  ): Promise<KnowledgeSource> {
    return this.base.request(
      `/dsphere/knowledge/sources/${encodeURIComponent(String(id))}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
  }

  /** DELETE /dsphere/knowledge/sources/:id — admin-only soft-delete. */
  async remove(id: number): Promise<DeleteKnowledgeSourceResponse> {
    return this.base.request(
      `/dsphere/knowledge/sources/${encodeURIComponent(String(id))}`,
      { method: 'DELETE' },
    );
  }
}
