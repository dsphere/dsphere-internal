import React, { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { api } from '../services/api';
import { useAuth } from './useAuth';

export interface SubscriptionTrialInfo {
  endsAt: string | null;
  description: string | null;
  isTrialMenusActive: boolean;
  trialMenuKeys: string[];
  activeTrialMenuKeys: string[];
}

export interface PlanNavGateState {
  /**
   * True after a successful `getSubscription()` for this session (or when subscription gating does not apply).
   * False while the first fetch is in flight or after a hard failure before any success — sidebar stays in skeleton
   * so a down server does not briefly show the full permission menu as if the plan were unrestricted.
   */
  planNavReady: boolean;
  planNavRestricted: boolean;
  planNavAccess: Record<string, boolean>;
  trial: SubscriptionTrialInfo | null;
}

const defaultGate: PlanNavGateState = {
  planNavReady: false,
  planNavRestricted: false,
  planNavAccess: {},
  trial: null,
};

const PlanNavAccessContext = createContext<PlanNavGateState>(defaultGate);

export function PlanNavAccessProvider({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const [gate, setGate] = useState<PlanNavGateState>(defaultGate);

  const isDesktopRunnerShell = typeof window !== 'undefined'
    && Boolean(window?.rdtaskJobs || window?.desktopRunner);

  useEffect(() => {
    if (isLoading) return;

    if (!user?.tenantId || isDesktopRunnerShell) {
      setGate({
        planNavReady: true,
        planNavRestricted: false,
        planNavAccess: {},
        trial: null,
      });
      return;
    }

    setGate(defaultGate);

    let cancelled = false;

    const refresh = async () => {
      try {
        const r = await api.getSubscription();
        if (cancelled) return;
        setGate({
          planNavReady: true,
          planNavRestricted: Boolean(r?.planNavRestricted),
          planNavAccess: (r?.planNavAccess && typeof r.planNavAccess === 'object')
            ? r.planNavAccess as Record<string, boolean>
            : {},
          trial: r?.trial ?? null,
        });
      } catch {
        if (cancelled) return;
        setGate((prev) => {
          if (prev.planNavReady) {
            return prev;
          }
          return { ...defaultGate };
        });
      }
    };

    void refresh();
    const intervalId = window.setInterval(() => { void refresh(); }, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [isLoading, user?.tenantId, isDesktopRunnerShell]);

  const value = useMemo(() => gate, [gate]);

  return (
    <PlanNavAccessContext.Provider value={value}>
      {children}
    </PlanNavAccessContext.Provider>
  );
}

export function usePlanNavAccess(): PlanNavGateState {
  return useContext(PlanNavAccessContext);
}
