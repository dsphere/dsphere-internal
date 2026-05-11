 

export interface SearchResult {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  url: string;
  updatedAt: string | null;
}

export interface RecentItem {
  entityType: string;
  entityId: string;
  title: string;
  url: string;
  visitedAt: string;
}

export interface WorkItem {
  source: 'notification' | 'todo' | 'approval';
  id: string;
  title: string;
  subtitle: string;
  priority: string | null;
  dueAt: string | null;
  actions: { key: string; label: string; variant: 'primary' | 'danger' | 'secondary' }[];
  entityUrl: string | null;
  createdAt: string | null;
}

export interface WorkCount {
  total: number;
  notifications: number;
  todos: number;
  approvals: number;
}

export interface SavedView {
  id: number;
  pageKey: string;
  label: string;
  filterSnapshot: Record<string, string>;
  isDefault: boolean;
  position: number;
}

export interface TraceNode {
  type: string;
  id: string;
  title: string;
  status: string;
  url: string;
}

export interface TraceEdge {
  from: string;
  to: string;
  label: string;
}

export interface TraceGraph {
  nodes: TraceNode[];
  edges: TraceEdge[];
}

export function mixinSearchRecentMywork<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    async globalSearch(q: string, types?: string[]): Promise<SearchResult[]> {
      const params = new URLSearchParams({ q });
      if (types && types.length > 0) params.append('types', types.join(','));
      return this.request(`/search?${params.toString()}`);
    }

    async getRecentItems(limit = 10): Promise<RecentItem[]> {
      return this.request(`/me/recent-items?limit=${limit}`);
    }

    async trackRecentItem(item: { entityType: string; entityId: string; title: string; url: string }): Promise<void> {
      return this.request('/me/recent-items', {
        method: 'POST',
        body: JSON.stringify(item),
        headers: { 'Content-Type': 'application/json' },
      });
    }

    async getMyWork(): Promise<WorkItem[]> {
      return this.request('/me/work');
    }

    async getMyWorkCount(): Promise<WorkCount> {
      return this.request('/me/work/count');
    }

    async performWorkAction(source: string, id: string, actionKey: string, payload?: any): Promise<any> {
      return this.request(`/me/work/${source}/${id}/actions/${actionKey}`, {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
        headers: { 'Content-Type': 'application/json' },
      });
    }

    async getSavedViews(pageKey: string): Promise<SavedView[]> {
      return this.request(`/me/saved-views?page=${encodeURIComponent(pageKey)}`);
    }

    async putSavedViews(pageKey: string, views: SavedView[]): Promise<SavedView[]> {
      return this.request(`/me/saved-views?page=${encodeURIComponent(pageKey)}`, {
        method: 'PUT',
        body: JSON.stringify({ views }),
        headers: { 'Content-Type': 'application/json' },
      });
    }

    async getTraceGraph(entityType: string, entityId: string): Promise<TraceGraph> {
      return this.request(`/traceability/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`);
    }
  };
}
