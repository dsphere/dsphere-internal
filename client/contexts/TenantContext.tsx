/**
 * TenantContext — exposes the current tenant's metadata and feature flags.
 *
 * During Phase 3 / pre-migration, tenantId may be null for existing users.
 * Feature checks fail-open (return true) when no tenant is resolved so that
 * existing functionality is not accidentally blocked during the migration.
 */
import React, { createContext, useContext, useMemo } from 'react';
import { User } from '../types';

export interface TenantInfo {
  tenantId: string | null;
  tenantSlug: string | null;
  tenantName: string | null;
}

interface TenantContextValue {
  tenant: TenantInfo;
  /** Returns true when a feature flag is enabled for the current tenant. Fail-open (true) when no tenant. */
  hasTenantFeature: (featureKey: string) => boolean;
}

const TenantContext = createContext<TenantContextValue>({
  tenant: { tenantId: null, tenantSlug: null, tenantName: null },
  hasTenantFeature: () => true
});

interface TenantProviderProps {
  user: User | null;
  /** Optional map of feature keys to boolean values, loaded from subscription API. */
  features?: Record<string, boolean>;
  children: React.ReactNode;
}

export function TenantProvider({ user, features = {}, children }: TenantProviderProps) {
  const tenant: TenantInfo = useMemo(() => ({
    tenantId: user?.tenantId ?? null,
    tenantSlug: user?.tenantSlug ?? null,
    tenantName: user?.tenantName ?? null
  }), [user]);

  const hasTenantFeature = useMemo(() => (featureKey: string): boolean => {
    if (!tenant.tenantId) return true; // pre-migration: fail-open
    if (!(featureKey in features)) return true; // unknown key: fail-open
    return Boolean(features[featureKey]);
  }, [tenant.tenantId, features]);

  const value = useMemo(() => ({ tenant, hasTenantFeature }), [tenant, hasTenantFeature]);

  return <TenantContext.Provider value={value} className="tenant-context-provider">{children}</TenantContext.Provider>;
}

export function useTenant(): TenantInfo {
  return useContext(TenantContext).tenant;
}

/**
 * Returns true when the current tenant has the given feature enabled.
 * Fails-open (true) when no tenant is resolved or feature key is unknown.
 */
export function useTenantFeature(featureKey: string): boolean {
  return useContext(TenantContext).hasTenantFeature(featureKey);
}
