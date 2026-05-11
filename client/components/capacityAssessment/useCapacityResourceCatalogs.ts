import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import type { CapacityResourceCatalogItem } from './CapacityResourceIdMultiSelect';

/** Enabled condition branches: code/label for templates; id + options for calculation rules. */
export type ConditionBranchCatalogItem = {
  id: string;
  code: string;
  label: string;
  /** Raw `options` JSON from API (array of { key, label, ... }). */
  options: unknown;
};

function normalizeConditionBranches(rows: Array<Record<string, unknown>>): ConditionBranchCatalogItem[] {
  return rows
    .filter((r) => r.is_enabled !== false)
    .map((r) => ({
      id: String(r.id ?? '').trim(),
      code: String(r.code ?? '').trim(),
      label: String(r.name ?? r.code ?? '').trim(),
      options: r.options,
    }))
    .filter((x) => x.code !== '' && x.id !== '');
}

function normalizeAppServices(rows: Array<Record<string, unknown>>): CapacityResourceCatalogItem[] {
  return rows
    .filter((r) => r.is_enabled !== false)
    .map((r) => ({
      id: String(r.id ?? ''),
      label: String(r.display_name ?? r.code ?? r.id ?? ''),
      subtitle: r.code != null ? String(r.code) : undefined,
    }))
    .filter((x) => x.id !== '');
}

function normalizeComponentTypes(rows: Array<Record<string, unknown>>): CapacityResourceCatalogItem[] {
  return rows
    .filter((r) => r.is_enabled !== false)
    .map((r) => ({
      id: String(r.id ?? ''),
      label: String(r.name ?? r.code ?? r.id ?? ''),
      subtitle: r.code != null ? String(r.code) : undefined,
    }))
    .filter((x) => x.id !== '');
}

/**
 * Loads enabled app services and component types for capacity admin id pickers (scoped fetch; drawer-only).
 */
export function useCapacityResourceCatalogs() {
  const [appItems, setAppItems] = useState<CapacityResourceCatalogItem[]>([]);
  const [compItems, setCompItems] = useState<CapacityResourceCatalogItem[]>([]);
  const [branchItems, setBranchItems] = useState<ConditionBranchCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(false);
      try {
        const [appRes, compRes, branchRes] = await Promise.all([
          api.getCapacityAssessmentAdminCollection('app-services'),
          api.getCapacityAssessmentAdminCollection('component-types'),
          api.getCapacityAssessmentAdminCollection('condition-branches'),
        ]);
        if (cancelled) return;
        setAppItems(normalizeAppServices(appRes.items ?? []));
        setCompItems(normalizeComponentTypes(compRes.items ?? []));
        setBranchItems(normalizeConditionBranches(branchRes.items ?? []));
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { appItems, compItems, branchItems, loading, error };
}
